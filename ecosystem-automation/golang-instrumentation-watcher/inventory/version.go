package inventory

import (
	"sort"

	"golang.org/x/mod/semver"
)

// IsValidVersion reports whether name is a valid semantic version directory
// name (with the leading "v", e.g. "v0.1.0").
func IsValidVersion(name string) bool {
	return semver.IsValid(name)
}

// sortVersionsDesc sorts versions newest-to-oldest in place using semantic
// version ordering.
func sortVersionsDesc(versions []string) {
	sort.SliceStable(versions, func(i, j int) bool {
		return semver.Compare(versions[i], versions[j]) > 0
	})
}
