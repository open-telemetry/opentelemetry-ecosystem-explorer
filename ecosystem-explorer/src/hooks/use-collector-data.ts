/*
 * Copyright The OpenTelemetry Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { useState, useEffect } from "react";
import type {
  VersionsIndex,
  CollectorComponent,
  CollectorDeprecationsIndex,
  CollectorIndex,
  IndexComponent,
} from "@/types/collector";
import type { DataState } from "./data-state";
import * as collectorData from "@/lib/api/collector-data";

export function useCollectorVersions(): DataState<VersionsIndex> {
  const [state, setState] = useState<DataState<VersionsIndex>>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const data = await collectorData.loadVersions();
        if (!cancelled) {
          setState({ data, loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

export function useCollectorIndex(): DataState<CollectorIndex> {
  const [state, setState] = useState<DataState<CollectorIndex>>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const data = await collectorData.loadIndex();
        if (!cancelled) {
          setState({ data, loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

export function useCollectorDeprecations(enabled = true): DataState<CollectorDeprecationsIndex> {
  const [state, setState] = useState<DataState<CollectorDeprecationsIndex>>({
    data: null,
    loading: enabled,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (!enabled) {
        setState({ data: null, loading: false, error: null });
        return;
      }

      setState({ data: null, loading: true, error: null });
      try {
        const data = await collectorData.loadDeprecationsIndex();
        if (!cancelled) setState({ data, loading: false, error: null });
      } catch (error) {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      }
    }

    void loadData();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return state;
}

export function useCollectorComponents(version?: string | null): DataState<IndexComponent[]> {
  const [state, setState] = useState<DataState<IndexComponent[]>>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (version === null) {
        setState({ data: null, loading: false, error: null });
        return;
      }

      setState({ data: null, loading: true, error: null });

      try {
        const data = version
          ? await collectorData.loadAllComponents(version)
          : await collectorData.loadAllComponents();
        if (!cancelled) {
          setState({ data, loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [version]);

  return state;
}

/**
 * The releases a single component appears in, newest first.
 *
 * Consumers that render per-version links must use this rather than
 * `useCollectorVersions`, whose index covers every Collector release —
 * including ones that predate the component and core-only patch releases that
 * carry no contrib entries at all.
 */
const COMPONENT_VERSIONS_LOADING: DataState<string[]> = { data: null, loading: true, error: null };
const COMPONENT_VERSIONS_IDLE: DataState<string[]> = { data: null, loading: false, error: null };

export function useComponentVersions(distribution: string, name: string): DataState<string[]> {
  const requestKey = JSON.stringify([distribution, name]);
  const enabled = Boolean(distribution && name);
  const [state, setState] = useState<DataState<string[]> & { requestKey: string }>({
    requestKey,
    data: null,
    loading: enabled,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (!distribution || !name) {
        setState({ requestKey, data: null, loading: false, error: null });
        return;
      }

      setState({ requestKey, data: null, loading: true, error: null });

      try {
        const data = await collectorData.loadComponentVersions(distribution, name);
        if (!cancelled) {
          setState({ requestKey, data, loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            requestKey,
            data: null,
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [requestKey, distribution, name]);

  if (state.requestKey === requestKey) return state;
  return enabled ? COMPONENT_VERSIONS_LOADING : COMPONENT_VERSIONS_IDLE;
}

const COLLECTOR_COMPONENT_LOADING: DataState<CollectorComponent> = {
  data: null,
  loading: true,
  error: null,
};
const COLLECTOR_COMPONENT_IDLE: DataState<CollectorComponent> = {
  data: null,
  loading: false,
  error: null,
};

export function useCollectorComponent(
  distribution: string,
  name: string,
  version: string
): DataState<CollectorComponent> {
  const requestKey = JSON.stringify([distribution, name, version]);
  const enabled = Boolean(distribution && name && version);
  const [state, setState] = useState<DataState<CollectorComponent> & { requestKey: string }>({
    requestKey,
    data: null,
    loading: enabled,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (!distribution || !name || !version) {
        setState({ requestKey, data: null, loading: false, error: null });
        return;
      }

      setState({ requestKey, data: null, loading: true, error: null });

      try {
        const data = await collectorData.loadComponent(distribution, name, version);
        if (!cancelled) {
          setState({ requestKey, data, loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            requestKey,
            data: null,
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [requestKey, distribution, name, version]);

  if (state.requestKey === requestKey) return state;
  return enabled ? COLLECTOR_COMPONENT_LOADING : COLLECTOR_COMPONENT_IDLE;
}

const COMPONENT_README_LOADING: DataState<string> = { data: null, loading: true, error: null };
const COMPONENT_README_IDLE: DataState<string> = { data: null, loading: false, error: null };

export function useComponentReadme(
  name: string,
  markdownHash: string | null | undefined
): DataState<string> {
  // Starts in loading, not idle - if this started false, a consumer would
  // briefly render its "no readme" state before the fetch even begins. See
  // the identical fix on the javaagent side (useLibraryReadme).
  const requestKey = JSON.stringify([name, markdownHash ?? null]);
  const enabled = Boolean(name && markdownHash);
  const [state, setState] = useState<DataState<string> & { requestKey: string }>({
    requestKey,
    data: null,
    loading: enabled,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (!name || !markdownHash) {
        setState({ requestKey, data: null, loading: false, error: null });
        return;
      }

      setState({ requestKey, data: null, loading: true, error: null });

      try {
        const data = await collectorData.loadComponentReadme(name, markdownHash);
        if (!cancelled) {
          setState({ requestKey, data, loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            requestKey,
            data: null,
            loading: false,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      }
    }

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [requestKey, name, markdownHash]);

  if (state.requestKey === requestKey) return state;
  return enabled ? COMPONENT_README_LOADING : COMPONENT_README_IDLE;
}
