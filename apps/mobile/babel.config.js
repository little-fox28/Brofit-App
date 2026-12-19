module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
      'nativewind/babel',
    ],
    plugins: [
      // Bundles Drizzle Kit `.sql` migration files as inline strings for offline startup migrations.
      ['inline-import', { extensions: ['.sql'] }],
    ],
  };
};
