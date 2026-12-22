module.exports = {
  env: {
    NEXT_PUBLIC_ANALYTICS_PRODUCTION: process.env.CONTEXT === 'production' ? '1' : '0',
    NEXT_PUBLIC_BUILD_YEAR: String(new Date().getFullYear()),
  },
};
