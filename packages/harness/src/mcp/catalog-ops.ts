/**
 * opendevv/harness/mcp/catalog-ops.ts
 *
 * Catalog data for running software: cloud providers, deploy platforms, containers and infrastructure as code,
 * CI/CD, observability and security scanning. Every entry was checked against the publisher's own docs or
 * repository (`source`) on `verifiedAt`. Types come from catalog.ts; this file imports nothing at runtime.
 *
 * Product names, logos and other marks belong to their owners.
 */
import type { McpCatalogEntry, McpHost, McpSecret } from './catalog';

const VERIFIED = '2026-12-17';
const NATIVE: readonly McpHost[] = ['desktop', 'companion'];

/** A key or token sent as `Authorization: Bearer <value>`. */
const bearer = (name: string, label: string, where: string, optional = false): McpSecret => ({
  name, label, where, header: 'Authorization', prefix: 'Bearer ', optional,
});

/** A secret passed to a stdio server as an environment variable. */
const variable = (name: string, label: string, where: string, optional = false): McpSecret => ({ name, label, where, optional });

/** The OAuth client a user registers with a publisher that offers no dynamic registration. */
const oauthClient = (prefix: string, where: string): McpSecret[] => [
  { name: `${prefix}_CLIENT_ID`, label: 'OAuth client ID', where, oauth: 'client-id', optional: false },
  { name: `${prefix}_CLIENT_SECRET`, label: 'OAuth client secret', where, oauth: 'client-secret', optional: false },
];

export const OPS_SERVERS: McpCatalogEntry[] = [
  /* ───────────── cloud ───────────── */
  {
    id: 'aws-mcp', name: 'AWS MCP Server', category: 'cloud', publisher: 'Amazon Web Services',
    homepage: 'https://docs.aws.amazon.com/agent-toolkit/latest/userguide/mcp-server.html',
    transport: 'http', url: 'https://aws-mcp.{region}.api.aws/mcp', params: [{ name: 'region', label: 'Region', default: 'us-east-1' }],
    auth: 'oauth', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['aws', 'api calls', 'documentation', 'skills'],
    source: 'https://docs.aws.amazon.com/agent-toolkit/latest/userguide/getting-started-aws-mcp-server.html', verifiedAt: VERIFIED,
    note: 'Signs in with AWS; actions follow your IAM permissions. Read-only mode needs the SigV4 proxy.',
  },
  {
    id: 'aws-knowledge', name: 'AWS Knowledge', category: 'cloud', publisher: 'Amazon Web Services',
    homepage: 'https://github.com/awslabs/mcp/tree/main/src/aws-knowledge-mcp-server',
    transport: 'http', url: 'https://knowledge-mcp.global.api.aws',
    auth: 'none', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['aws', 'documentation', 'regional availability'],
    source: 'https://github.com/awslabs/mcp/tree/main/src/aws-knowledge-mcp-server', verifiedAt: VERIFIED,
    note: 'No account needed; rate limited. The AWS MCP Server already includes these documentation tools.',
  },
  {
    id: 'azure', name: 'Azure', category: 'cloud', publisher: 'Microsoft', homepage: 'https://github.com/microsoft/mcp/tree/main/servers/Azure.Mcp.Server',
    transport: 'stdio', command: 'npx', args: ['-y', '@azure/mcp@latest', 'server', 'start'],
    readOnly: { kind: 'arg', args: ['--read-only'] },
    auth: 'none', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['azure', 'storage', 'cosmos db', 'monitor', 'resources'],
    source: 'https://github.com/microsoft/mcp/blob/main/servers/Azure.Mcp.Server/README.md', verifiedAt: VERIFIED,
    note: 'Uses your local Azure sign-in, such as az login; actions follow your Azure role assignments.',
  },
  {
    id: 'google-cloud', name: 'Google Cloud', category: 'cloud', publisher: 'Google', homepage: 'https://docs.cloud.google.com/sdk/use-gcloud-mcp',
    transport: 'http', url: 'https://cloudcli.googleapis.com/mcp',
    auth: 'oauth', secrets: oauthClient('GOOGLE_CLOUD', 'https://console.cloud.google.com/auth/clients/create'), trust: 'vendor', hosts: NATIVE, tags: ['gcloud', 'bigquery', 'compute', 'iam'],
    source: 'https://docs.cloud.google.com/sdk/use-gcloud-mcp', verifiedAt: VERIFIED,
    note: 'Preview. Needs the Cloud CLI Execution API turned on and your own OAuth client; commands are not limited to reads.',
  },
  {
    id: 'cloudflare', name: 'Cloudflare', category: 'cloud', publisher: 'Cloudflare',
    homepage: 'https://developers.cloudflare.com/agents/model-context-protocol/mcp-servers-for-cloudflare/',
    transport: 'http', url: 'https://mcp.cloudflare.com/mcp', auth: 'oauth',
    secrets: [bearer('CLOUDFLARE_API_TOKEN', 'API token', 'https://dash.cloudflare.com/profile/api-tokens', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['workers', 'dns', 'r2', 'zero trust'],
    source: 'https://github.com/cloudflare/mcp', verifiedAt: VERIFIED,
    note: 'Choose read-only permissions on the consent screen, or use a read-only token.',
  },

  /* ───────────── deploy ───────────── */
  {
    id: 'vercel', name: 'Vercel', category: 'deploy', publisher: 'Vercel', homepage: 'https://vercel.com/docs/agent-resources/vercel-mcp',
    transport: 'http', url: 'https://mcp.vercel.com',
    auth: 'oauth', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['deployments', 'projects', 'logs', 'docs'],
    source: 'https://vercel.com/docs/agent-resources/vercel-mcp', verifiedAt: VERIFIED,
    note: 'Sign-in accepts clients with a client metadata document or clients Vercel has approved.',
  },
  {
    id: 'netlify', name: 'Netlify', category: 'deploy', publisher: 'Netlify', homepage: 'https://docs.netlify.com/build/build-with-ai/netlify-mcp-server/',
    transport: 'http', url: 'https://mcp.netlify.com/mcp',
    auth: 'oauth', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['deploys', 'sites', 'functions', 'forms'],
    source: 'https://docs.netlify.com/build/build-with-ai/netlify-mcp-server/', verifiedAt: VERIFIED,
  },
  {
    id: 'render', name: 'Render', category: 'deploy', publisher: 'Render', homepage: 'https://render.com/docs/mcp-server',
    transport: 'http', url: 'https://mcp.render.com/mcp', auth: 'header',
    secrets: [bearer('RENDER_API_KEY', 'API key', 'https://dashboard.render.com/u/settings?add-api-key')],
    trust: 'vendor', hosts: NATIVE, tags: ['services', 'deploys', 'logs', 'postgres'],
    source: 'https://render.com/docs/mcp-server', verifiedAt: VERIFIED,
    note: 'Pick a workspace first. Writes are limited to deploys and environment variables.',
  },

  /* ───────────── containers and infrastructure as code ───────────── */
  {
    id: 'docker-mcp-toolkit', name: 'Docker MCP Toolkit', category: 'containers', publisher: 'Docker',
    homepage: 'https://docs.docker.com/ai/mcp-catalog-and-toolkit/',
    transport: 'stdio', command: 'docker', args: ['mcp', 'gateway', 'run'],
    auth: 'none', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['containers', 'gateway', 'catalog'],
    source: 'https://docs.docker.com/ai/mcp-catalog-and-toolkit/get-started/', verifiedAt: VERIFIED,
    note: 'Needs Docker Desktop with MCP Toolkit turned on. Each server keeps its own credentials there.',
  },
  {
    id: 'kubernetes', name: 'Kubernetes', category: 'containers', publisher: 'containers organization',
    homepage: 'https://github.com/containers/kubernetes-mcp-server',
    transport: 'stdio', command: 'npx', args: ['-y', 'kubernetes-mcp-server@latest'],
    auth: 'none', secrets: [], trust: 'community', hosts: NATIVE, tags: ['clusters', 'pods', 'helm', 'kubeconfig'],
    source: 'https://github.com/containers/kubernetes-mcp-server', verifiedAt: VERIFIED,
    note: 'Uses your kubeconfig. Read-only mode is read_only = true in a --config file; RBAC is the real limit.',
  },
  {
    id: 'terraform', name: 'Terraform', category: 'containers', publisher: 'HashiCorp', homepage: 'https://developer.hashicorp.com/terraform/mcp-server',
    transport: 'http', url: 'https://mcp.terraform.io/mcp', auth: 'header',
    secrets: [bearer('TFE_TOKEN', 'HCP Terraform API token', 'https://developer.hashicorp.com/terraform/cloud-docs/users-teams-organizations/users#create-a-token')],
    trust: 'vendor', hosts: NATIVE, tags: ['infrastructure as code', 'registry', 'modules', 'workspaces'],
    source: 'https://developer.hashicorp.com/terraform/mcp-server/deploy/remote-mcp', verifiedAt: VERIFIED,
    note: 'Beta; serves HCP Terraform organizations in the United States and has no destructive tools.',
  },
  {
    id: 'pulumi', name: 'Pulumi', category: 'containers', publisher: 'Pulumi', homepage: 'https://www.pulumi.com/docs/ai/mcp-server/',
    transport: 'http', url: 'https://mcp.ai.pulumi.com/mcp', auth: 'oauth',
    secrets: [bearer('PULUMI_ACCESS_TOKEN', 'Access token', 'https://app.pulumi.com/account/tokens', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['infrastructure as code', 'stacks', 'resources', 'policies'],
    source: 'https://www.pulumi.com/docs/ai/mcp-server/', verifiedAt: VERIFIED,
    note: 'Some tools need an Essentials, Pro or Enterprise organization.',
  },

  /* ───────────── CI/CD ───────────── */
  {
    id: 'circleci', name: 'CircleCI', category: 'ci', publisher: 'CircleCI', homepage: 'https://circleci.com/docs/guides/toolkit/circleci-mcp-overview/',
    transport: 'http', url: 'https://mcp.circleci.com/v1/mcp', auth: 'oauth',
    secrets: [bearer('CIRCLECI_TOKEN', 'Personal API token', 'https://app.circleci.com/settings/user/tokens', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['pipelines', 'builds', 'test results', 'flaky tests'],
    source: 'https://circleci.com/docs/guides/toolkit/connecting-to-the-circleci-mcp-server/', verifiedAt: VERIFIED,
    note: 'Includes write tools such as rerunning and cancelling workflows.',
  },
  {
    id: 'buildkite', name: 'Buildkite', category: 'ci', publisher: 'Buildkite', homepage: 'https://buildkite.com/docs/apis/mcp-server',
    transport: 'http', url: 'https://mcp.buildkite.com/mcp', readOnly: { kind: 'url', url: 'https://mcp.buildkite.com/mcp/readonly' },
    auth: 'oauth', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['pipelines', 'builds', 'agents', 'test engine'],
    source: 'https://buildkite.com/docs/apis/mcp-server', verifiedAt: VERIFIED,
    note: 'API tokens use https://mcp.buildkite.com/direct instead of sign-in.',
  },

  /* ───────────── observability ───────────── */
  {
    id: 'sentry', name: 'Sentry', category: 'observability', publisher: 'Sentry', homepage: 'https://mcp.sentry.dev',
    transport: 'http', url: 'https://mcp.sentry.dev/mcp', auth: 'oauth',
    secrets: [{
      name: 'SENTRY_AUTH_TOKEN', label: 'User auth token', where: 'https://sentry.io/settings/account/api/auth-tokens/',
      header: 'Authorization', prefix: 'Sentry-Bearer ', optional: true,
    }],
    trust: 'vendor', hosts: NATIVE, tags: ['errors', 'issues', 'traces', 'releases'],
    source: 'https://github.com/getsentry/sentry-mcp', verifiedAt: VERIFIED,
    note: 'For read-only access, choose only Inspect on the consent screen.',
  },
  {
    id: 'datadog', name: 'Datadog', category: 'observability', publisher: 'Datadog', homepage: 'https://docs.datadoghq.com/mcp_server/',
    transport: 'http', url: 'https://mcp.{site}/v1/mcp', params: [{ name: 'site', label: 'Datadog site', default: 'datadoghq.com' }],
    auth: 'oauth', secrets: [bearer('DD_ACCESS_TOKEN', 'Personal access token', 'https://app.datadoghq.com/personal-settings/access-tokens', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['metrics', 'logs', 'traces', 'monitors', 'incidents'],
    source: 'https://docs.datadoghq.com/mcp_server/setup/', verifiedAt: VERIFIED,
    note: 'An admin must turn on MCP access. Write tools are controlled by the MCP Write Access setting and roles.',
  },
  {
    id: 'grafana', name: 'Grafana', category: 'observability', publisher: 'Grafana Labs',
    homepage: 'https://grafana.com/docs/grafana-cloud/ai-tools/mcp-servers/cloud-mcp/',
    transport: 'http', url: 'https://mcp.grafana.com/mcp/{stack}.grafana.net', params: [{ name: 'stack', label: 'Grafana Cloud stack name' }],
    auth: 'oauth', secrets: [], trust: 'vendor', hosts: NATIVE, tags: ['dashboards', 'prometheus', 'loki', 'alerts'],
    source: 'https://grafana.com/docs/grafana-cloud/ai-tools/mcp-servers/cloud-mcp/', verifiedAt: VERIFIED,
    note: 'Grafana Cloud only; users need the Assistant Cloud MCP User role. Self-managed Grafana uses uvx mcp-grafana.',
  },
  {
    id: 'pagerduty', name: 'PagerDuty', category: 'observability', publisher: 'PagerDuty',
    homepage: 'https://docs.pagerduty.com/ai-automation/advance/pagerduty-mcp-server',
    transport: 'http', url: 'https://mcp.pagerduty.com/mcp', readOnly: { kind: 'query', name: 'tool_groups', value: 'read-only-tools' },
    auth: 'oauth', secrets: oauthClient('PAGERDUTY', 'https://docs.pagerduty.com/developer/register-an-app'),
    trust: 'vendor', hosts: NATIVE, tags: ['incidents', 'on-call', 'services', 'escalations'],
    source: 'https://docs.pagerduty.com/ai-automation/advance/pagerduty-mcp-server', verifiedAt: VERIFIED,
    note: 'Sign-in uses an app you register in PagerDuty. EU accounts use https://mcp.eu.pagerduty.com/mcp.',
  },
  {
    id: 'honeycomb', name: 'Honeycomb', category: 'observability', publisher: 'Honeycomb',
    homepage: 'https://docs.honeycomb.io/integrations/mcp/configuration-guide',
    transport: 'http', url: 'https://mcp.honeycomb.io/mcp', auth: 'oauth',
    secrets: [bearer('HONEYCOMB_API_KEY', 'Management API key (KEY_ID:SECRET)', 'https://docs.honeycomb.io/configure/teams/manage-api-keys', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['traces', 'queries', 'slos', 'boards'],
    source: 'https://docs.honeycomb.io/integrations/mcp/configuration-guide', verifiedAt: VERIFIED,
    note: 'Needs Honeycomb Intelligence. EU teams use https://mcp.eu1.honeycomb.io/mcp.',
  },

  /* ───────────── security ───────────── */
  {
    id: 'sonarqube', name: 'SonarQube', category: 'security', publisher: 'SonarSource', homepage: 'https://docs.sonarsource.com/sonarqube-mcp-server/',
    transport: 'http', url: 'https://api.sonarcloud.io/mcp', auth: 'header',
    secrets: [bearer('SONARQUBE_TOKEN', 'User token', 'https://docs.sonarsource.com/sonarqube-cloud/managing-your-account/managing-tokens/')],
    readOnly: { kind: 'header', name: 'SONARQUBE_READ_ONLY', value: 'true' },
    trust: 'vendor', hosts: NATIVE, tags: ['code quality', 'issues', 'quality gates', 'security hotspots'],
    source: 'https://github.com/SonarSource/sonarqube-mcp-server', verifiedAt: VERIFIED,
    note: 'For SonarQube Cloud. SonarQube Server 2026.3 and later serve the same tools at <server>/mcp.',
  },
  {
    id: 'semgrep', name: 'Semgrep', category: 'security', publisher: 'Semgrep', homepage: 'https://docs.semgrep.dev/mcp/overview',
    transport: 'http', url: 'https://semgrep.dev/api/mcp', readOnly: { kind: 'url', url: 'https://semgrep.dev/api/mcp/read-only' },
    auth: 'oauth', secrets: [bearer('SEMGREP_APP_TOKEN', 'API token', 'https://semgrep.dev/orgs/-/settings/tokens/api', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['static analysis', 'findings', 'supply chain', 'secrets'],
    source: 'https://docs.semgrep.dev/mcp/overview', verifiedAt: VERIFIED,
    note: 'Beta; needs a Teams or Enterprise plan. The local scanner runs with semgrep mcp.',
  },
  {
    id: 'snyk', name: 'Snyk', category: 'security', publisher: 'Snyk',
    homepage: 'https://docs.snyk.io/agent-security/agentic-security-with-snyk-studio/getting-started-with-snyk-studio',
    transport: 'stdio', command: 'npx', args: ['-y', 'snyk@latest', 'mcp', '-t', 'stdio'], auth: 'header',
    secrets: [variable('SNYK_TOKEN', 'Personal access token', 'https://app.snyk.io/account/personal-access-tokens', true)],
    trust: 'vendor', hosts: NATIVE, tags: ['dependencies', 'containers', 'code scanning', 'iac'],
    source: 'https://docs.snyk.io/agent-security/agentic-security-with-snyk-studio/getting-started-with-snyk-studio', verifiedAt: VERIFIED,
    note: 'Without a token, sign in once with snyk auth. Scanning your own code needs Snyk Code.',
  },
];
