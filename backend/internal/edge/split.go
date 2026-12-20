package edge

import (
	"context"
	"crypto/tls"
	"errors"
	"net"
	"strings"
	"time"

	"lyingcircles.com/internal/limit"
)

// How many TLS handshakes may run at the same time, in all and from one
// address: a handshake may take 10 s, and whoever starts very many of them
// would otherwise keep the server busy for nothing.
const (
	maxHandshakes        = 1024
	maxHandshakesPerAddr = 32
)

// Split accepts TLS connections from l and sorts them by the name the client
// asked for, so that TURN and the website can share port 443. Connections for
// name come out of the first listener, all others out of the second.
func Split(l net.Listener, conf *tls.Config, name string) (named, others net.Listener) {
	ctx, cancel := context.WithCancel(context.Background())
	a := &branch{l, ctx, cancel, make(chan net.Conn)}
	b := &branch{l, ctx, cancel, make(chan net.Conn)}

	shaking := limit.NewCounter(maxHandshakes, maxHandshakesPerAddr)
	sortIn := func(raw net.Conn, key string) {
		defer shaking.Release(key)
		c := tls.Server(raw, conf)
		hctx, cancel := context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
		if err := c.HandshakeContext(hctx); err != nil {
			raw.Close()
			return
		}
		state := c.ConnectionState()
		if state.NegotiatedProtocol == "acme-tls/1" {
			c.Close()
			return
		}
		to := b
		if strings.EqualFold(state.ServerName, name) {
			to = a
		}
		select {
		case to.conns <- c:
		case <-ctx.Done():
			c.Close()
		}
	}
	go func() {
		defer cancel()
		for {
			raw, err := l.Accept()
			switch {
			case errors.Is(err, net.ErrClosed):
				return
			case err != nil: // e.g. too many open files, which passes
				select {
				case <-ctx.Done():
					return
				case <-time.After(100 * time.Millisecond):
				}
			default:
				key, _ := limit.Key(raw.RemoteAddr().String())
				if !shaking.Acquire(key) {
					raw.Close()
					continue
				}
				go sortIn(raw, key)
			}
		}
	}()
	return a, b
}

// branch is one of the two sides. Closing one closes both.
type branch struct {
	net.Listener
	ctx    context.Context
	cancel context.CancelFunc
	conns  chan net.Conn
}

func (b *branch) Accept() (net.Conn, error) {
	select {
	case c := <-b.conns:
		return c, nil
	case <-b.ctx.Done():
		return nil, net.ErrClosed
	}
}

func (b *branch) Close() error {
	b.cancel()
	return b.Listener.Close()
}
