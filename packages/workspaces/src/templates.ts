/**
 * OpenDevv-v0/workspace/templates.ts
 *
 * Starter templates offered when a new cloud sandbox is created.
 */
export const TEMPLATES = {
  blank: {
    label: 'Blank',
    files: {
      'index.html':
        '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>New project</title>\n</head>\n<body>\n</body>\n</html>\n',
    },
  },
  web: {
    label: 'HTML · CSS · JS',
    files: {
      'index.html':
        '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>Starter</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <main>\n    <h1>Ready when you are</h1>\n    <p>Describe what to build in the chat.</p>\n  </main>\n  <script src="app.js"></script>\n</body>\n</html>\n',
      'style.css':
        'body {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  font-family: system-ui, sans-serif;\n  color: #0a1216;\n  background: #f1f4f4;\n}\n',
      'app.js': "console.log('starter ready');\n",
    },
  },
};
