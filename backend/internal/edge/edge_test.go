package edge

import (
	"bufio"
	"crypto/tls"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

const turnName = "turn.example.com"

// setup returns the address of a port that is shared by website and TURN, and
// the TURN connections, already decrypted.
func setup(t *testing.T) (string, net.Listener) {
	t.Helper()
	certs := httptest.NewTLSServer(http.NotFoundHandler()) // only for its certificate
	defer certs.Close()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	named, others := Split(l, &tls.Config{Certificates: certs.TLS.Certificates, NextProtos: []string{"h2", "http/1.1"}}, turnName)
	web := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, r.Proto) })}
	go web.Serve(others)
	t.Cleanup(func() { web.Close() })
	return l.Addr().String(), named
}

func TestWebsiteSharesThePort(t *testing.T) {
	addr, _ := setup(t)
	// A client that says nothing must not hold up the others.
	silent, err := net.Dial("tcp", addr)
	if err != nil {
		t.Fatal(err)
	}
	defer silent.Close()
	for _, h2 := range []bool{false, true} {
		c := &http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{
			TLSClientConfig: &tls.Config{ServerName: "example.com", InsecureSkipVerify: true}, ForceAttemptHTTP2: h2,
		}}
		res, err := c.Get("https://" + addr)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(res.Body)
		res.Body.Close()
		want := map[bool]string{false: "HTTP/1.1", true: "HTTP/2.0"}[h2]
		if string(body) != want {
			t.Errorf("got %q, want %s", body, want)
		}
	}
}

func TestTURNReachesLiveKitWithTheAddressOfTheBrowser(t *testing.T) {
	addr, named := setup(t)
	livekit, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer livekit.Close()
	go ForwardTURN(named, livekit.Addr().String())

	browser, err := tls.Dial("tcp", addr, &tls.Config{ServerName: turnName, InsecureSkipVerify: true})
	if err != nil {
		t.Fatal(err)
	}
	defer browser.Close()
	if _, err := io.WriteString(browser, "allocate\n"); err != nil {
		t.Fatal(err)
	}

	in, err := livekit.Accept()
	if err != nil {
		t.Fatal(err)
	}
	defer in.Close()
	in.SetDeadline(time.Now().Add(5 * time.Second))
	r := bufio.NewReader(in)
	header, _ := r.ReadString('\n')
	_, port, _ := net.SplitHostPort(addr)
	want := fmt.Sprintf("PROXY TCP4 127.0.0.1 127.0.0.1 %d %s\r\n", browser.LocalAddr().(*net.TCPAddr).Port, port)
	if header != want {
		t.Errorf("header %q, want %q", header, want)
	}
	if line, _ := r.ReadString('\n'); line != "allocate\n" {
		t.Errorf("LiveKit got %q", line)
	}

	// Answers go back, and when LiveKit hangs up, so does the browser.
	io.WriteString(in, "relayed\n")
	in.Close()
	browser.SetDeadline(time.Now().Add(5 * time.Second))
	if rest, err := io.ReadAll(browser); string(rest) != "relayed\n" || err != nil {
		t.Errorf("browser got %q, %v", rest, err)
	}
}

func TestProxyHeaderForIPv6(t *testing.T) {
	from := &net.TCPAddr{IP: net.ParseIP("2001:db8::1"), Port: 50000}
	to := &net.TCPAddr{IP: net.ParseIP("192.0.2.7"), Port: 443}
	got, err := proxyHeader(from, to)
	if want := "PROXY TCP6 2001:db8::1 ::ffff:192.0.2.7 50000 443\r\n"; string(got) != want || err != nil {
		t.Errorf("got %q, %v, want %q", got, err, want)
	}
	if _, err := proxyHeader(&net.UDPAddr{}, to); err == nil {
		t.Error("only TCP has a PROXY header here")
	}
}
