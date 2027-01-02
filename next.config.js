module.exports = {
  env: {
    NEXT_PUBLIC_ANALYTICS_PRODUCTION: process.env.CONTEXT === 'production' ? '1' : '0',
    // The Knowledge Challenge is built into previews only (see utils/knowledge/config.mjs).
    NEXT_PUBLIC_KNOWLEDGE_PREVIEW: ['deploy-preview', 'branch-deploy', 'dev', 'dev-server'].includes(process.env.CONTEXT) ? '1' : '0',
    NEXT_PUBLIC_BUILD_YEAR: String(new Date().getFullYear()),
  },
};
