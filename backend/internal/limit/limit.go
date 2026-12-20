// Package limit keeps anybody from asking too often, so that nobody can fill a
// server with rooms or flood it: everybody has a bucket of tokens that fills up
// again over time, and each request takes one.
package limit

import (
	"net/netip"
	"sync"
	"time"
)

// maxKeys is how many buckets a Limiter keeps at most. Beyond that it lets new
// ones through untracked rather than turn people away; MAX_ROOMS still holds.
const maxKeys = 1 << 16

// Limiter has a bucket per key, such as an address.
type Limiter struct {
	mu      sync.Mutex
	burst   float64
	every   time.Duration // one token comes back after every
	buckets map[string]*bucket
	swept   time.Time
}

type bucket struct {
	tokens float64
	at     time.Time
}

// New returns a Limiter whose buckets hold burst tokens, one of which comes
// back after every.
func New(burst int, every time.Duration) *Limiter {
	return &Limiter{burst: float64(burst), every: every, buckets: map[string]*bucket{}}
}

// Allow takes a token from the bucket of key, if there is one left.
func (l *Limiter) Allow(key string) bool { return l.allowAt(key, time.Now()) }

func (l *Limiter) allowAt(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if now.Sub(l.swept) > time.Minute {
		l.sweep(now)
	}
	b := l.buckets[key]
	if b == nil {
		if len(l.buckets) >= maxKeys {
			return true
		}
		b = &bucket{tokens: l.burst, at: now}
		l.buckets[key] = b
	}
	b.tokens = l.fill(b, now)
	b.at = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

func (l *Limiter) fill(b *bucket, now time.Time) float64 {
	return min(l.burst, b.tokens+float64(now.Sub(b.at))/float64(l.every))
}

// sweep forgets the buckets that are full again, as if they had never been used.
func (l *Limiter) sweep(now time.Time) {
	for key, b := range l.buckets {
		if l.fill(b, now) >= l.burst {
			delete(l.buckets, key)
		}
	}
	l.swept = now
}

// Key is who connects from remoteAddr (host:port), for a Limiter. With IPv6
// that is the network of 64 bits one connection usually has to itself, as it
// may use any address in it. This machine has no key: it is not limited, which
// keeps development and health checks out of it.
func Key(remoteAddr string) (key string, limited bool) {
	ap, err := netip.ParseAddrPort(remoteAddr)
	if err != nil {
		return remoteAddr, true
	}
	a := ap.Addr().Unmap().WithZone("")
	switch {
	case a.IsLoopback():
		return "", false
	case a.Is6():
		p, _ := a.Prefix(64)
		return p.String(), true
	}
	return a.String(), true
}

// Counter counts what is open at the same time, such as connections, in all
// and per key, and refuses more than its limits.
type Counter struct {
	mu          sync.Mutex
	total, each int
	n           int
	per         map[string]int
}

// NewCounter returns a Counter that allows total at once, and each per key.
func NewCounter(total, each int) *Counter {
	return &Counter{total: total, each: each, per: map[string]int{}}
}

// Acquire counts one more for key, unless a limit is reached. Whoever gets
// true has to Release it again.
func (c *Counter) Acquire(key string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.n >= c.total || c.per[key] >= c.each {
		return false
	}
	c.n++
	c.per[key]++
	return true
}

// Release counts one less for key.
func (c *Counter) Release(key string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.n--
	if c.per[key]--; c.per[key] <= 0 {
		delete(c.per, key)
	}
}
