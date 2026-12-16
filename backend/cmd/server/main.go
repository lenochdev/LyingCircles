// Command server runs the Lying Circles backend.
package main

import (
	"cmp"
	"context"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"lyingcircles.com/internal/httpapi"
	"lyingcircles.com/internal/room"
	"lyingcircles.com/internal/voice"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var v *voice.Server
	var onMove func()
	if u := os.Getenv("LIVEKIT_URL"); u != "" {
		var err error
		if v, err = voice.New(u, os.Getenv("LIVEKIT_API_KEY"), os.Getenv("LIVEKIT_API_SECRET")); err != nil {
			return err
		}
		onMove = v.Nudge
	} else {
		slog.Warn("LIVEKIT_URL is not set, voice is disabled")
	}

	hub := room.NewHub(onMove)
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
		for range time.Tick(10 * time.Minute) {
			hub.Sweep(time.Now())
		}
	}()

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
