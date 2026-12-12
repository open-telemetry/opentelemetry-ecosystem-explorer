package instrumentation

import (
	"testing"

	"github.com/open-telemetry/opentelemetry-ecosystem-explorer/golang-instrumentation-watcher/metadata"
)

func TestModuleVersions(t *testing.T) {
	tags := []string{
		"instrumentation/net/http/otelhttp/v0.62.0",
		"instrumentation/net/http/otelhttp/v0.9.0",
		"instrumentation/net/http/otelhttp/v0.10.0",
		"instrumentation/github.com/gin-gonic/gin/otelgin/v0.62.0",
		"instrumentation/vendor/pkg", // "/v" is not a valid semver, ignored
		"v1.44.0",                    // bare repo-wide tag, ignored
	}

	got := ModuleVersions(tags)

	if got["instrumentation/net/http/otelhttp"] != "v0.62.0" {
		t.Errorf("otelhttp version = %q, want v0.62.0", got["instrumentation/net/http/otelhttp"])
	}
	if got["instrumentation/github.com/gin-gonic/gin/otelgin"] != "v0.62.0" {
		t.Errorf("otelgin version = %q, want v0.62.0", got["instrumentation/github.com/gin-gonic/gin/otelgin"])
	}
	if _, ok := got["instrumentation"]; ok {
		t.Error("non-semver /vendor tag should not appear in the version map")
	}
	if _, ok := got["v1.44.0"]; ok {
		t.Error("bare repo-wide tag should not appear in the version map")
	}
	if len(got) != 2 {
		t.Errorf("len(ModuleVersions) = %d, want 2", len(got))
	}

	// Verify highest semver wins when v0.10.0 appears before v0.9.0 in tag list.
	multi := ModuleVersions([]string{
		"instrumentation/foo/v0.10.0",
		"instrumentation/foo/v0.9.0",
	})
	if multi["instrumentation/foo"] != "v0.10.0" {
		t.Errorf("multi version = %q, want v0.10.0", multi["instrumentation/foo"])
	}
}

func TestApplyModuleVersions(t *testing.T) {
	libs := []Library{
		{Metadata: metadata.Metadata{
			Name:       "otelgin",
			SourcePath: "instrumentation/github.com/gin-gonic/gin/otelgin",
			Module:     metadata.Module{Path: "go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin"},
		}},
		{Metadata: metadata.Metadata{
			Name:       "otelunknown",
			SourcePath: "instrumentation/example/otelunknown",
			Module:     metadata.Module{Path: "go.opentelemetry.io/contrib/instrumentation/example/otelunknown"},
		}},
		{Metadata: metadata.Metadata{
			Name:       "otelchttp-client",
			SourcePath: "instrumentation/net/http/otelchttp/client",
			Module:     metadata.Module{Path: "go.opentelemetry.io/otelc-contrib/instrumentation/net/http/otelchttp"},
		}},
		{Metadata: metadata.Metadata{
			Name:       "otelchttp-parent-source",
			SourcePath: "instrumentation/net/http",
			Module:     metadata.Module{Path: "go.opentelemetry.io/otelc-contrib/instrumentation/net/http/otelchttp/server"},
		}},
	}
	versions := map[string]string{
		"instrumentation/github.com/gin-gonic/gin/otelgin": "v0.62.0",
		"instrumentation/net/http/otelchttp":               "v1.2.3",
		"instrumentation/net/http/otelchttp/server":        "v1.4.0",
	}

	ApplyModuleVersions(libs, versions)

	if libs[0].Module.Version != "v0.62.0" {
		t.Errorf("otelgin version = %q, want v0.62.0", libs[0].Module.Version)
	}
	if libs[1].Module.Version != "" {
		t.Errorf("otelunknown version = %q, want empty (no matching tag)", libs[1].Module.Version)
	}
	if libs[2].Module.Version != "v1.2.3" {
		t.Errorf("otelchttp-client version = %q, want v1.2.3", libs[2].Module.Version)
	}
	if libs[3].Module.Version != "v1.4.0" {
		t.Errorf("otelchttp-parent-source version = %q, want v1.4.0", libs[3].Module.Version)
	}
}

func TestModuleTagKey_BoundaryAndRootGuards(t *testing.T) {
	cases := []struct {
		name       string
		modPath    string
		sourcePath string
		want       string
	}{
		{
			name:       "empty sourcePath returns empty",
			modPath:    "go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp",
			sourcePath: "",
			want:       "",
		},
		{
			name:       "dot sourcePath does not match dot in domain",
			modPath:    "go.opentelemetry.io/contrib",
			sourcePath: ".",
			want:       "",
		},
		{
			name:       "slash sourcePath returns empty",
			modPath:    "go.opentelemetry.io/contrib",
			sourcePath: "/",
			want:       "",
		},
		{
			name:       "segment boundary prevents partial prefix match on http vs http2",
			modPath:    "go.opentelemetry.io/contrib/instrumentation/net/http2",
			sourcePath: "instrumentation/net/http",
			want:       "instrumentation/net/http",
		},
		{
			name:       "cleans trailing slash on sourcePath",
			modPath:    "go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp",
			sourcePath: "instrumentation/net/http/otelhttp/",
			want:       "instrumentation/net/http/otelhttp",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := moduleTagKey(tc.modPath, tc.sourcePath); got != tc.want {
				t.Errorf("moduleTagKey(%q, %q) = %q, want %q", tc.modPath, tc.sourcePath, got, tc.want)
			}
		})
	}
}

func TestApplyModuleVersions_StabilityInference(t *testing.T) {
	libs := []Library{
		{Metadata: metadata.Metadata{
			Name:       "stable-lib",
			SourcePath: "otelc/stable",
			Stability:  metadata.StabilityUnknown,
			Module:     metadata.Module{Path: "go.opentelemetry.io/otelc/stable"},
		}},
		{Metadata: metadata.Metadata{
			Name:       "experimental-lib",
			SourcePath: "otelc/experimental",
			Stability:  metadata.StabilityUnknown,
			Module:     metadata.Module{Path: "go.opentelemetry.io/otelc/experimental"},
		}},
		{Metadata: metadata.Metadata{
			Name:       "explicitly-stable-lib",
			SourcePath: "otelc/explicit",
			Stability:  metadata.StabilityStable, // Explicitly set to stable, should not be inferred
			Module:     metadata.Module{Path: "go.opentelemetry.io/otelc/explicit"},
		}},
	}
	versions := map[string]string{
		"otelc/stable":       "v1.0.0",
		"otelc/experimental": "v0.10.0",
		"otelc/explicit":     "v0.5.0",
	}

	ApplyModuleVersions(libs, versions)

	if libs[0].Stability != metadata.StabilityStable {
		t.Errorf("stable-lib stability = %v, want Stable", libs[0].Stability)
	}
	if libs[1].Stability != metadata.StabilityExperimental {
		t.Errorf("experimental-lib stability = %v, want Experimental", libs[1].Stability)
	}
	if libs[2].Stability != metadata.StabilityStable {
		t.Errorf("explicitly-stable-lib stability = %v, want Stable (should not be overwritten)", libs[2].Stability)
	}
}
