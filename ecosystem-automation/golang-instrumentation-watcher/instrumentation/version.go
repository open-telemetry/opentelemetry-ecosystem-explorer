package instrumentation

import (
	"path"
	"strings"

	"golang.org/x/mod/semver"

	"github.com/open-telemetry/opentelemetry-ecosystem-explorer/golang-instrumentation-watcher/metadata"
)

// ModuleVersions maps repo-relative module paths to their semantic version,
// derived from go-contrib's per-module git tags. For example the tag
// "instrumentation/net/http/otelhttp/v0.62.0" yields
// {"instrumentation/net/http/otelhttp": "v0.62.0"}. Bare repo-wide tags (no
// module path) are ignored.
func ModuleVersions(tags []string) map[string]string {
	versions := make(map[string]string)
	for _, tag := range tags {
		idx := strings.LastIndex(tag, "/v")
		if idx == -1 {
			continue
		}
		ver := tag[idx+1:]
		if !semver.IsValid(ver) {
			continue
		}
		prefix := tag[:idx]
		if prev, ok := versions[prefix]; !ok || semver.Compare(ver, prev) > 0 {
			versions[prefix] = ver
		}
	}
	return versions
}

// ApplyModuleVersions sets each [Library]'s Module.Version from versions, the
// per-module map produced by [ModuleVersions]. The exact tag key is derived
// by locating the library's SourcePath within the full module path. Libraries
// without a matching entry are left unchanged.
// It also infers library stability if currently unspecified.
func ApplyModuleVersions(libs []Library, versions map[string]string) {
	for i := range libs {
		modPath := libs[i].Module.Path
		if modPath != "" {
			tagKey := moduleTagKey(modPath, libs[i].SourcePath)
			if v, ok := versions[tagKey]; ok {
				libs[i].Module.Version = v
			}
		}

		if libs[i].Stability == metadata.StabilityUnknown {
			v := libs[i].Module.Version
			if v != "" && semver.Compare(v, "v1.0.0") >= 0 {
				libs[i].Stability = metadata.StabilityStable
			} else {
				libs[i].Stability = metadata.StabilityExperimental
			}
		}
	}
}

// moduleTagKey derives the git tag prefix for modPath from SourcePath.
// When metadata.yaml lives in a subpackage of the Go module (e.g. SourcePath
// is "instrumentation/net/http/otelchttp/client" while modPath ends with
// "instrumentation/net/http/otelchttp"), it walks up SourcePath until it
// matches modPath.
func moduleTagKey(modPath, sourcePath string) string {
	if sourcePath == "" {
		return ""
	}
	dir := path.Clean(sourcePath)
	if dir == "." || dir == "/" {
		return ""
	}
	if key, ok := matchSegmentSubpath(modPath, dir); ok {
		return key
	}
	for dir != "." && dir != "/" {
		if modPath == dir || strings.HasSuffix(modPath, "/"+dir) {
			return dir
		}
		parent := path.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return sourcePath
}

func matchSegmentSubpath(modPath, dir string) (string, bool) {
	if modPath == dir || strings.HasPrefix(modPath, dir+"/") {
		return modPath, true
	}
	if idx := strings.Index(modPath, "/"+dir+"/"); idx != -1 {
		return modPath[idx+1:], true
	}
	if strings.HasSuffix(modPath, "/"+dir) {
		return dir, true
	}
	return "", false
}
