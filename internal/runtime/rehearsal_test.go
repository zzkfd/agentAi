package runtime

import (
	"context"
	"os"
	"strings"
	"testing"
)

func TestDeliveryRehearsal(t *testing.T) {
	dir := t.TempDir()
	s := &rehearsalSandbox{dir: dir}
	run := func(step string) (string, error) {
		return s.Exec(context.Background(), CommandSpec{Argv: []string{"sh", "-lc", "fixture:" + step}}, nil)
	}
	if _, err := run("review"); err == nil {
		t.Fatal("expected missing policy error")
	}
	if _, err := run("implement"); err != nil {
		t.Fatal(err)
	}
	if text, err := run("review"); err == nil || !strings.Contains(text, "3/5") {
		t.Fatalf("first review %v: %s", err, text)
	}
	if _, err := run("implement"); err != nil {
		t.Fatal(err)
	}
	for _, step := range []string{"review", "integration", "regression"} {
		if text, err := run(step); err != nil || !strings.Contains(text, "5/5") {
			t.Fatalf("%s %v: %s", step, err, text)
		}
	}
	if _, err := os.Stat(dir + "/first-failure.md"); err != nil {
		t.Fatal(err)
	}
}

func TestDeliveryRehearsalGuard(t *testing.T) {
	s := &rehearsalSandbox{dir: t.TempDir()}
	for _, args := range [][]string{{"sh", "-lc", "custom"}, {"other"}, {"sh", "-lc", "fixture:scope; echo extra"}, {"sh", "-lc", "fixture:../../other"}} {
		if _, err := s.Exec(context.Background(), CommandSpec{Argv: args}, nil); err == nil {
			t.Errorf("accepted %v", args)
		}
	}
	ctx, stop := context.WithCancel(context.Background())
	stop()
	if _, err := s.Exec(ctx, CommandSpec{}, nil); err != context.Canceled {
		t.Fatal("cancel ignored")
	}
}
