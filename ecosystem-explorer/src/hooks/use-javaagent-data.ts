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
  InstrumentationData,
  InstrumentationListEntry,
} from "@/types/javaagent";
import type { DataState } from "./data-state";
import * as javaagentData from "@/lib/api/javaagent-data";

export function useVersions(): DataState<VersionsIndex> {
  const [state, setState] = useState<DataState<VersionsIndex>>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const data = await javaagentData.loadVersions();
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

const INSTRUMENTATIONS_LOADING: DataState<InstrumentationListEntry[]> = {
  data: null,
  loading: true,
  error: null,
};

export function useInstrumentations(version: string): DataState<InstrumentationListEntry[]> {
  // Tag results with the version that produced them. The effect only resets state
  // after render, so without this the first render after a version change would
  // return the previous version's inventory.
  const [state, setState] = useState<DataState<InstrumentationListEntry[]> & { version: string }>({
    version,
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (!version) {
        setState({ version, data: null, loading: false, error: null });
        return;
      }

      try {
        const data = await javaagentData.loadAllInstrumentations(version);
        if (!cancelled) {
          setState({ version, data, loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            version,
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

  return state.version === version ? state : INSTRUMENTATIONS_LOADING;
}

const LIBRARY_README_LOADING: DataState<string> = { data: null, loading: true, error: null };
const LIBRARY_README_IDLE: DataState<string> = { data: null, loading: false, error: null };

export function useLibraryReadme(
  name: string,
  markdownHash: string | null | undefined
): DataState<string> {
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
        const data = await javaagentData.loadLibraryReadme(name, markdownHash);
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
  return enabled ? LIBRARY_README_LOADING : LIBRARY_README_IDLE;
}

const INSTRUMENTATION_LOADING: DataState<InstrumentationData> = {
  data: null,
  loading: true,
  error: null,
};
const INSTRUMENTATION_IDLE: DataState<InstrumentationData> = {
  data: null,
  loading: false,
  error: null,
};

export function useInstrumentation(name: string, version: string): DataState<InstrumentationData> {
  const requestKey = JSON.stringify([name, version]);
  const enabled = Boolean(name && version);
  const [state, setState] = useState<DataState<InstrumentationData> & { requestKey: string }>({
    requestKey,
    data: null,
    loading: enabled,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (!name || !version) {
        setState({ requestKey, data: null, loading: false, error: null });
        return;
      }

      setState({ requestKey, data: null, loading: true, error: null });

      try {
        const data = await javaagentData.loadInstrumentation(name, version);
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
  }, [requestKey, name, version]);

  if (state.requestKey === requestKey) return state;
  return enabled ? INSTRUMENTATION_LOADING : INSTRUMENTATION_IDLE;
}

const INSTRUMENTATION_VERSIONS_LOADING: DataState<string[]> = {
  data: null,
  loading: true,
  error: null,
};
const INSTRUMENTATION_VERSIONS_IDLE: DataState<string[]> = {
  data: null,
  loading: false,
  error: null,
};

/**
 * The Java Agent releases a single instrumentation appears in, newest first.
 */
export function useInstrumentationVersions(name: string): DataState<string[]> {
  const requestKey = name;
  const enabled = Boolean(name);
  const [state, setState] = useState<DataState<string[]> & { requestKey: string }>({
    requestKey,
    data: null,
    loading: enabled,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      if (!name) {
        setState({ requestKey, data: null, loading: false, error: null });
        return;
      }

      setState({ requestKey, data: null, loading: true, error: null });

      try {
        const data = await javaagentData.loadInstrumentationVersions(name);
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
  }, [requestKey, name]);

  if (state.requestKey === requestKey) return state;
  return enabled ? INSTRUMENTATION_VERSIONS_LOADING : INSTRUMENTATION_VERSIONS_IDLE;
}
