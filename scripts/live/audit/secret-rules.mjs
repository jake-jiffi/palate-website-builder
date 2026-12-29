// Made by scripts/update-secret-rules.mjs from gitleaks v8.30.1 (https://github.com/gitleaks/gitleaks). Don't edit it by hand.
// MIT License. Copyright (c) 2019 Zachary Rice
//
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
// files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
// modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
// Software is furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
// WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
// COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
// ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// Each: [gitleaks' name, what it is, pattern, flags, how random it has to look]
export const FROM = 'gitleaks v8.30.1';
export const RULES = [
  ["anthropic-admin-api-key","an Anthropic key","\\b(sk-ant-admin01-[a-zA-Z0-9_\\-]{93}AA)(?![\\w-])","",0],
  ["anthropic-api-key","an Anthropic key","\\b(sk-ant-api03-[a-zA-Z0-9_\\-]{93}AA)(?![\\w-])","",0],
  ["aws-access-token","an Amazon Web Services key","\\b((?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16})\\b","",3],
  ["aws-amazon-bedrock-api-key-long-lived","an Amazon Web Services key","\\b(ABSK[A-Za-z0-9+/]{109,269}={0,2})(?![\\w-])","",3],
  ["aws-amazon-bedrock-api-key-short-lived","an Amazon Web Services key","bedrock-api-key-YmVkcm9jay5hbWF6b25hd3MuY29t","",3],
  ["gcp-api-key","a Google key","\\b(AIza[\\w-]{35})(?![\\w-])","",4],
  ["github-app-token","a GitHub token","(?:ghu|ghs)_[0-9a-zA-Z]{36}","",3],
  ["github-fine-grained-pat","a GitHub token","github_pat_\\w{82}","",3],
  ["github-oauth","a GitHub token","gho_[0-9a-zA-Z]{36}","",3],
  ["github-pat","a GitHub token","ghp_[0-9a-zA-Z]{36}","",3],
  ["github-refresh-token","a GitHub token","ghr_[0-9a-zA-Z]{36}","",3],
  ["huggingface-access-token","a Hugging Face token","\\b(hf_(?:[a-zA-Z]{34}))(?![\\w-])","",2],
  ["huggingface-organization-api-token","a Hugging Face token","\\b(api_org_(?:[a-zA-Z]{34}))(?![\\w-])","",2],
  ["npm-access-token","an npm token","\\b(npm_[a-z0-9]{36})(?![\\w-])","i",2],
  ["openai-api-key","an OpenAI key","\\b(sk-(?:proj|svcacct|admin)-(?:[A-Za-z0-9_-]{74}|[A-Za-z0-9_-]{58})T3BlbkFJ(?:[A-Za-z0-9_-]{74}|[A-Za-z0-9_-]{58})\\b|sk-[a-zA-Z0-9]{20}T3BlbkFJ[a-zA-Z0-9]{20})(?![\\w-])","",3],
  ["sendgrid-api-token","a SendGrid key","\\b(SG\\.[a-z0-9=_\\-\\.]{66})(?![\\w-])","i",2],
  ["shopify-access-token","a Shopify key","shpat_[a-fA-F0-9]{32}","",2],
  ["shopify-custom-access-token","a Shopify key","shpca_[a-fA-F0-9]{32}","",2],
  ["shopify-private-app-access-token","a Shopify key","shppa_[a-fA-F0-9]{32}","",2],
  ["shopify-shared-secret","a Shopify key","shpss_[a-fA-F0-9]{32}","",2],
  ["slack-app-token","a Slack key","xapp-\\d-[A-Z0-9]+-\\d+-[a-z0-9]+","i",2],
  ["slack-bot-token","a Slack key","xoxb-[0-9]{10,13}-[0-9]{10,13}[a-zA-Z0-9-]*","",3],
  ["slack-config-access-token","a Slack key","xoxe.xox[bp]-\\d-[A-Z0-9]{163,166}","i",2],
  ["slack-config-refresh-token","a Slack key","xoxe-\\d-[A-Z0-9]{146}","i",2],
  ["slack-legacy-bot-token","a Slack key","xoxb-[0-9]{8,14}-[a-zA-Z0-9]{18,26}","",2],
  ["slack-legacy-token","a Slack key","xox[os]-\\d+-\\d+-\\d+-[a-fA-F\\d]+","",2],
  ["slack-legacy-workspace-token","a Slack key","xox[ar]-(?:\\d-)?[0-9a-zA-Z]{8,48}","",2],
  ["slack-user-token","a Slack key","xox[pe](?:-[0-9]{10,13}){3}-[a-zA-Z0-9-]{28,34}","",2],
  ["slack-webhook-url","a Slack key","(?:https?://)?hooks.slack.com/(?:services|workflows|triggers)/[A-Za-z0-9+/]{43,56}","",0],
  ["stripe-access-token","a Stripe key","\\b((?:sk|rk)_(?:test|live|prod)_[a-zA-Z0-9]{10,99})(?![\\w-])","",2],
];
