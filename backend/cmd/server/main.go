// Command server runs Lying Circles: the page, the games and the way to the
// media server. With DOMAIN it serves HTTPS on its own, gets the certificates
// itself and shares port 443 with the TURN server of LiveKit.
//
// "server health" asks the running server whether it answers, for the health
// check of the container, which has no other program to ask with.
package main

import (
	"cmp"
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"golang.org/x/crypto/acme/autocert"

	"lyingcircles.com/internal/edge"
	"lyingcircles.com/internal/httpapi"
	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/room"
	"lyingcircles.com/internal/voice"
)

func main() {
	if len(os.Args) == 2 && os.Args[1] == "health" {
		if err := health(); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if err := loadCatalog(); err != nil {
		slog.Error("load catalog", "err", err)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	var v *voice.Server
	if u := os.Getenv("LIVEKIT_URL"); u != "" {
		var err error
		if v, err = voice.New(u, os.Getenv("LIVEKIT_API_KEY"), os.Getenv("LIVEKIT_API_SECRET")); err != nil {
			return err
		}
	} else {
		slog.Warn("LIVEKIT_URL is not set, voice is disabled")
	}
	opt, err := roomOptions()
	if err != nil {
		return err
	}
	hub := newHub(ctx, v, opt)

	var static fs.FS
	if dir := os.Getenv("STATIC_DIR"); dir != "" {
		static = os.DirFS(dir)
	}
	l, httpSrv, turn, err := listen()
	if err != nil {
		return err
	}
	srv := &http.Server{
		Handler:           httpapi.New(hub, v, static),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       60 * time.Second,
		BaseContext:       func(net.Listener) context.Context { return ctx },
	}
	serveDone := make(chan struct{})
	shutdownDone := make(chan error, 1)
	go func() {
		select {
		case <-ctx.Done():
			timeout, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			if httpSrv != nil {
				_ = httpSrv.Shutdown(timeout)
			}
			shutdownDone <- srv.Shutdown(timeout)
		case <-serveDone:
			if httpSrv != nil {
				_ = httpSrv.Close()
			}
			shutdownDone <- nil
		}
	}()
	slog.Info("listening", "addr", l.Addr(), "https", os.Getenv("DOMAIN") != "", "turn", turn,
		"voice", v != nil, "static", static != nil)
	err = srv.Serve(l)
	close(serveDone)
	shutdownErr := <-shutdownDone
	if err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return shutdownErr
}

// health asks the server on this machine for /healthz, the way it is served:
// with DOMAIN over HTTPS on port 443, with its certificate checked, so that an
// expired one shows too; otherwise over HTTP on ADDR.
func health() error {
	client := &http.Client{Timeout: 5 * time.Second}
	url := "http://" + localAddr(cmp.Or(os.Getenv("ADDR"), ":8080")) + "/healthz"
	if domain := strings.TrimSpace(os.Getenv("DOMAIN")); domain != "" {
		url = "https://127.0.0.1/healthz"
		client.Transport = &http.Transport{TLSClientConfig: &tls.Config{ServerName: domain}}
	}
	res, err := client.Get(url)
	if err != nil {
		return err
	}
	res.Body.Close()
	if res.StatusCode >= 300 {
		return fmt.Errorf("health: %s", res.Status)
	}
	return nil
}

// localAddr is where on this machine a server listening on addr is reached.
func localAddr(addr string) string {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return addr
	}
	if ip := net.ParseIP(host); host == "" || ip != nil && ip.IsUnspecified() {
		host = "127.0.0.1"
	}
	return net.JoinHostPort(host, port)
}

// listen returns where the page is served. Without DOMAIN that is plain HTTP
// on ADDR, for development. With it, it is HTTPS on port 443, and connections
// for turn.<DOMAIN> go on to LiveKit at LIVEKIT_TURN, if that is set.
func listen() (l net.Listener, httpSrv *http.Server, turn bool, err error) {
	domain := strings.TrimSpace(os.Getenv("DOMAIN"))
	if domain == "" {
		l, err = net.Listen("tcp", cmp.Or(os.Getenv("ADDR"), ":8080"))
		return l, nil, false, err
	}
	if strings.ContainsAny(domain, " \t/:\\") || strings.HasSuffix(domain, ".") {
		return nil, nil, false, fmt.Errorf("DOMAIN must be a bare host name, not %q", domain)
	}
	turnAddr := os.Getenv("LIVEKIT_TURN")
	turnDomain := "turn." + domain
	hosts := []string{domain}
	if turnAddr != "" {
		hosts = append(hosts, turnDomain)
	}
	certs := &autocert.Manager{
		Prompt:     autocert.AcceptTOS,
		HostPolicy: autocert.HostWhitelist(hosts...),
		Cache:      autocert.DirCache(cmp.Or(os.Getenv("DATA_DIR"), "/data")),
	}
	if l, err = net.Listen("tcp", ":443"); err != nil {
		return nil, nil, false, err
	}
	l80, err := net.Listen("tcp", ":80")
	if err != nil {
		_ = l.Close()
		return nil, nil, false, err
	}
	redirect := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "Use HTTPS", http.StatusBadRequest)
			return
		}
		host := r.Host
		if h, _, splitErr := net.SplitHostPort(host); splitErr == nil {
			host = h
		}
		if !strings.EqualFold(host, domain) {
			http.Error(w, "Misdirected Request", http.StatusMisdirectedRequest)
			return
		}
		http.Redirect(w, r, "https://"+domain+r.URL.RequestURI(), http.StatusFound)
	})
	httpSrv = &http.Server{
		Handler:           certs.HTTPHandler(redirect),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       30 * time.Second,
	}
	go func() {
		// Answers the certificate authority and sends everybody else to HTTPS.
		if err := httpSrv.Serve(l80); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("port 80", "err", err)
		}
	}()
	if turnAddr == "" {
		return tls.NewListener(l, certs.TLSConfig()), httpSrv, false, nil
	}
	named, others := edge.Split(l, certs.TLSConfig(), turnDomain)
	go edge.ForwardTURN(named, turnAddr)
	return others, httpSrv, true, nil
}

// roomOptions limits how many rooms there can be and how long abandoned ones
// stay. Anybody who knows the address can open rooms.
func roomOptions() (room.Options, error) {
	var opt room.Options
	if s := os.Getenv("MAX_ROOMS"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 {
			return opt, fmt.Errorf("MAX_ROOMS must be a positive number, not %q", s)
		}
		opt.MaxRooms = n
	}
	if s := os.Getenv("IDLE_TIME"); s != "" {
		d, err := time.ParseDuration(s)
		if err != nil || d < time.Minute {
			return opt, fmt.Errorf("IDLE_TIME must be a duration of at least 1m, such as 30m or 2h, not %q", s)
		}
		opt.IdleTime = d
	}
	return opt, nil
}

// newHub also keeps the voice rooms in line with where people are.
func newHub(ctx context.Context, v *voice.Server, opt room.Options) *room.Hub {
	if v != nil {
		opt.OnMove = v.Nudge
	}
	hub := room.NewHub(opt)
	if v != nil {
		go v.Run(ctx, httpapi.VoiceAllowed(hub))
	}
	go func() {
		tick := time.NewTicker(time.Minute)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case now := <-tick.C:
				hub.Sweep(now)
			}
		}
	}()
	return hub
}

// loadCatalog loads the roles that whoever runs the server offers to every
// game, from role sets in CATALOG_DIR and CATALOG_FILE, see docs/rolesets.
func loadCatalog() error {
	if dir := os.Getenv("CATALOG_DIR"); dir != "" {
		if err := roleset.LoadCatalogDir(dir); err != nil {
			return fmt.Errorf("CATALOG_DIR: %w", err)
		}
	}
	if file := os.Getenv("CATALOG_FILE"); file != "" {
		if err := roleset.LoadCatalogFile(file); err != nil {
			return fmt.Errorf("CATALOG_FILE: %w", err)
		}
	}
	return nil
}
