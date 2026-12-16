// Command server runs the Lying Circles backend, either as a website of its own
// or as a game server that signs in to a central site.
package main

import (
	"cmp"
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"lyingcircles.com/internal/httpapi"
	"lyingcircles.com/internal/media"
	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/room"
	"lyingcircles.com/internal/tunnel"
	"lyingcircles.com/internal/voice"
)

func main() {
	if err := loadBotCCatalog(); err != nil {
		slog.Error("load botc catalog", "err", err)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	run := runSite
	if os.Getenv("CENTRAL_URL") != "" {
		run = runGameServer
	}
	if err := run(ctx); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

// runSite serves the page and the games under one address.
func runSite(ctx context.Context) error {
	var v *voice.Server
	if u := os.Getenv("LIVEKIT_URL"); u != "" {
		var err error
		if v, err = voice.New(u, os.Getenv("LIVEKIT_API_KEY"), os.Getenv("LIVEKIT_API_SECRET")); err != nil {
			return err
		}
	} else {
		slog.Warn("LIVEKIT_URL is not set, voice is disabled")
	}
	hub := newHub(ctx, v, room.Options{})

	var static fs.FS
	if dir := os.Getenv("STATIC_DIR"); dir != "" {
		static = os.DirFS(dir)
	}
	srv := &http.Server{
		Addr:              cmp.Or(os.Getenv("ADDR"), ":8080"),
		Handler:           httpapi.New(hub, v, static),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		<-ctx.Done()
		timeout, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		srv.Shutdown(timeout)
	}()
	slog.Info("listening", "addr", srv.Addr, "voice", v != nil, "static", static != nil)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// runGameServer has no address of its own; everything but audio and video comes
// through the connection to the central site.
func runGameServer(ctx context.Context) error {
	name := os.Getenv("SERVER_NAME")
	if strings.TrimSpace(name) == "" {
		return errors.New("SERVER_NAME is missing")
	}
	var udpPort, tcpPort, apiPort, maxRooms int
	for _, v := range []struct {
		to   *int
		name string
		def  string
	}{
		{&udpPort, "MEDIA_UDP_PORT", "7882"},
		{&tcpPort, "MEDIA_TCP_PORT", "7881"},
		{&apiPort, "LIVEKIT_PORT", "7880"},
		{&maxRooms, "MAX_ROOMS", "2"},
	} {
		n, err := strconv.Atoi(cmp.Or(os.Getenv(v.name), v.def))
		if err != nil || n < 1 {
			return fmt.Errorf("%s must be a positive number", v.name)
		}
		*v.to = n
	}
	secret, err := loadSecret(cmp.Or(os.Getenv("DATA_DIR"), "/data"))
	if err != nil {
		return err
	}

	m := media.New(cmp.Or(os.Getenv("LIVEKIT_BIN"), "/livekit-server"), apiPort, udpPort, tcpPort)
	defer m.Stop()
	key, apiSecret := m.Credentials()
	v, err := voice.New(m.URL(), key, apiSecret)
	if err != nil {
		return err
	}
	// Strangers open rooms here, so abandoned ones must not block the server.
	hub := newHub(ctx, v, room.Options{MaxRooms: maxRooms, IdleTime: time.Hour, LobbyTime: 10 * time.Minute})
	c := &tunnel.Client{
		URL: os.Getenv("CENTRAL_URL"), Secret: secret, Name: name,
		UDPPort: udpPort, TCPPort: tcpPort, Media: m, Handler: httpapi.New(hub, v, nil),
	}
	c.Run(ctx)
	return nil
}

// newHub also keeps the voice rooms in line with where people are.
func newHub(ctx context.Context, v *voice.Server, opt room.Options) *room.Hub {
	if v != nil {
		opt.OnMove = v.Nudge
	}
	hub := room.NewHub(opt)
	if v != nil {
		go v.Run(ctx, func(name, identity string) bool {
			code, space, ok := voice.SplitRoomName(name)
			if !ok {
				return true // not one of our rooms
			}
			r, err := hub.Get(code)
			if err != nil {
				return false
			}
			_, cur := r.Whereabouts(identity)
			return cur == space
		})
	}
	go func() {
		for range time.Tick(time.Minute) {
			hub.Sweep(time.Now())
		}
	}()
	return hub
}

func loadBotCCatalog() error {
	if dir := os.Getenv("BOTC_CATALOG_DIR"); dir != "" {
		if err := roleset.LoadCatalogDir(dir); err != nil {
			return fmt.Errorf("BOTC_CATALOG_DIR: %w", err)
		}
	}
	if file := os.Getenv("BOTC_CATALOG_FILE"); file != "" {
		if err := roleset.LoadCatalogFile(file); err != nil {
			return fmt.Errorf("BOTC_CATALOG_FILE: %w", err)
		}
	}
	return nil
}

// loadSecret creates the secret on the first start. Links contain an id that
// depends on it, so it has to stay the same.
func loadSecret(dir string) (string, error) {
	file := filepath.Join(dir, "server.key")
	b, err := os.ReadFile(file)
	if errors.Is(err, fs.ErrNotExist) {
		secret := rand.Text() + rand.Text()
		return secret, os.WriteFile(file, []byte(secret), 0o600)
	}
	return strings.TrimSpace(string(b)), err
}
