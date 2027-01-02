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
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Seo } from "@/components/seo/seo";
import { StatusPill } from "@/components/ui/status-pill";
import { ConfigurationBuilder } from "@/features/java-agent/configuration/configuration-builder-page";
import {
  useConfigSchema,
  useConfigStarter,
  useConfigVersions,
} from "@/hooks/use-configuration-data";
import { useVersions } from "@/hooks/use-javaagent-data";
import type { ConfigurationTarget } from "@/lib/yaml-generator";
import type { ConfigVersionInfo, GroupNode } from "@/types/configuration";
import { SubNav } from "@/v1/components/layout/sub-nav";

interface HeaderSelectProps {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

function HeaderSelect({ id, label, value, options, onChange }: HeaderSelectProps) {
  return (
    <div className="td-sort">
      <label htmlFor={id} className="td-sort__label">
        {label}
      </label>
      <select
        id={id}
        className="td-sort__select"
        value={value}
        disabled={options.length === 0}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The version marked latest, else the first one. Empty until the versions are in. */
function latestOf(versions: ConfigVersionInfo[]): string {
  return (versions.find((v) => v.is_latest) ?? versions[0])?.version ?? "";
}

export function JavaConfigurationBuilderPageV1() {
  const { t } = useTranslation("java-agent");
  const schemaIndex = useConfigVersions();
  const agentIndex = useVersions();
  const schemaVersions = schemaIndex.data?.versions ?? [];
  const agentVersions = agentIndex.data?.versions ?? [];

  const [pickedSchema, setPickedSchema] = useState("");
  const [pickedAgent, setPickedAgent] = useState("");
  const [target, setTarget] = useState<ConfigurationTarget>("javaagent");
  const [activeTab, setActiveTab] = useState("sdk");
  const schemaVersion = pickedSchema || latestOf(schemaVersions);
  const agentVersion = pickedAgent || latestOf(agentVersions);

  const schema = useConfigSchema(schemaVersion);
  const starter = useConfigStarter(schemaVersion);
  const root = schema.data as GroupNode | null;

  const versionOptions = (versions: ConfigVersionInfo[]) =>
    versions.map(({ version, is_latest }) => ({
      value: version,
      label: is_latest ? `${version} ${t("releaseComparison.latest")}` : version,
    }));

  let error = "";
  if (schemaIndex.error) error = t("builder.error.versions");
  else if (schema.error) error = t("builder.error.schema");
  else if (starter.error) error = t("builder.error.template");

  return (
    <div className="td-list-page td-jbuilder">
      <Seo />
      <SubNav
        crumbs={[
          { label: t("configList.crumbs.explorer"), href: "/" },
          { label: t("configList.crumbs.javaAgent"), href: "/java-agent" },
          { label: t("configList.crumbs.configuration"), href: "/java-agent/configuration" },
          { label: t("builder.title") },
        ]}
      />
      <header className="td-list-page__header td-box td-box--light">
        <div className="td-box__container">
          <div className="td-list-page__heading">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="td-list-page__title">{t("builder.title")}</h1>
              <StatusPill stability="beta" />
            </div>
            <p className="td-jcfg-lead">
              {t("builder.description")}{" "}
              <a
                href="https://opentelemetry.io/docs/zero-code/java/agent/declarative-configuration/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground underline"
              >
                {t("builder.links.declarativeConfig")}
              </a>{" "}
              ·{" "}
              <a
                href="https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/new"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground underline"
              >
                {t("builder.links.reportIssue")}
              </a>
            </p>
          </div>
          <div className="td-list-page__controls">
            {/* scripts/generate-test-config.mjs waits for this id. */}
            <HeaderSelect
              id="schema-version-select"
              label={t("builder.sections.schema")}
              value={schemaVersion}
              options={versionOptions(schemaVersions)}
              onChange={setPickedSchema}
            />
            <HeaderSelect
              id="java-agent-version-select"
              label={t("builder.sections.agent")}
              value={agentVersion}
              options={versionOptions(agentVersions)}
              onChange={setPickedAgent}
            />
            {agentIndex.error && (
              <p role="status" className="text-muted-foreground text-sm">
                {t("builder.error.versions")}
              </p>
            )}
            <HeaderSelect
              id="target-select"
              label={t("builder.sections.target")}
              value={target}
              options={[
                { value: "javaagent", label: t("builder.target.javaagent") },
                { value: "spring_starter", label: t("builder.target.springStarter") },
              ]}
              onChange={(value) => setTarget(value as ConfigurationTarget)}
            />
          </div>
        </div>
      </header>

      <div className="td-box td-box--light td-list-page__body">
        <div className="td-box__container">
          {error ? (
            <div role="alert" className="td-empty">
              <p className="td-empty__title">{error}</p>
            </div>
          ) : !root || starter.loading ? (
            <div className="td-list-loading" role="status" aria-live="polite">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              <span>
                {schemaIndex.loading ? t("builder.loading.versions") : t("builder.loading.schema")}
              </span>
            </div>
          ) : (
            <ConfigurationBuilder
              schema={root}
              schemaVersion={schemaVersion}
              starter={starter.data}
              javaAgentVersion={agentVersion}
              javaAgentVersionsError={agentIndex.error}
              target={target}
              activeTab={activeTab}
              onTabChange={setActiveTab}
            />
          )}
        </div>
      </div>
    </div>
  );
}
