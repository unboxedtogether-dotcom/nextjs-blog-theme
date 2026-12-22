import React from 'react';
import Document, { Html, Head, Main, NextScript } from 'next/document';
import { generateCssVariables } from '../utils/theme-utils';
import { firstPaintScript } from '../utils/first-paint.mjs';

class MyDocument extends Document {
  render() {
    const cssVars = generateCssVariables();

    return (
      <Html lang="en">
        <Head>
          <link rel="icon" href="/favicon.ico" sizes="any" />
          <link rel="icon" href="/favicon.png" type="image/png" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
          <meta name="theme-color" content="#1843f4" />
          <link rel="describedby" href="/llms.txt" type="text/markdown" />
          <style>{`:root{${cssVars}}`}</style>
          <script dangerouslySetInnerHTML={{ __html: firstPaintScript }} />
        </Head>
        <body className="antialiased text-lg bg-white text-gray-900 leading-relaxed">
          <Main />
          <NextScript />
        </body>
      </Html>
    );
  }
}

export default MyDocument;
