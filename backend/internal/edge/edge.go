// Package edge is what faces the internet: port 443, shared by the website and
// TURN, and the way on from there to the TURN server of LiveKit.
package edge

import (
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/netip"
	"time"
)

// ForwardTURN passes every connection from l on to the TURN server of LiveKit
// at addr. TLS ends here, so LiveKit expects plain TURN there (external_tls)
// and, first of all, a PROXY header (proxy_protocol) with the address of the
// browser. TURN repeats that address to the browser, and Firefox gives up when
// it is a local one instead. It returns when l is closed.
func ForwardTURN(l net.Listener, addr string) {
	for {
		c, err := l.Accept()
		if err != nil {
			return // Split only fails once it is closed
		}
		go forward(c, addr)
	}
}

func forward(c net.Conn, addr string) {
	defer c.Close()
	header, err := proxyHeader(c.RemoteAddr(), c.LocalAddr())
	if err != nil {
		slog.Warn("turn: unexpected address", "err", err)
		return
	}
	up, err := net.DialTimeout("tcp", addr, 5*time.Second)
	if err != nil {
		slog.Warn("turn: LiveKit does not answer", "addr", addr, "err", err)
		return
	}
	defer up.Close()
	_ = up.SetWriteDeadline(time.Now().Add(5 * time.Second))
	if _, err := up.Write(header); err != nil {
		return
	}
	_ = up.SetWriteDeadline(time.Time{})
	// When one side is done, so is the other.
	done := make(chan struct{}, 2)
	go func() { io.Copy(up, c); done <- struct{}{} }()
	go func() { io.Copy(c, up); done <- struct{}{} }()
	<-done
}

// proxyHeader is version 1 of the PROXY protocol: who connected to whom.
func proxyHeader(from, to net.Addr) ([]byte, error) {
	src, ok1 := addrPort(from)
	dst, ok2 := addrPort(to)
	if !ok1 || !ok2 {
		return nil, fmt.Errorf("%v to %v", from, to)
	}
	family := "TCP4"
	if src.Addr().Is6() || dst.Addr().Is6() {
		family = "TCP6"
		src = netip.AddrPortFrom(netip.AddrFrom16(src.Addr().As16()), src.Port())
		dst = netip.AddrPortFrom(netip.AddrFrom16(dst.Addr().As16()), dst.Port())
	}
	return fmt.Appendf(nil, "PROXY %s %s %s %d %d\r\n",
		family, src.Addr(), dst.Addr(), src.Port(), dst.Port()), nil
}

func addrPort(a net.Addr) (netip.AddrPort, bool) {
	t, ok := a.(*net.TCPAddr)
	if !ok || t == nil {
		return netip.AddrPort{}, false
	}
	ap := t.AddrPort()
	if !ap.IsValid() {
		return netip.AddrPort{}, false
	}
	return netip.AddrPortFrom(ap.Addr().Unmap().WithZone(""), ap.Port()), true
}
