const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

// Wraps endpoints that handle health answers. A database error can carry the
// rejected row (and so the answers) in its message or detail, and an uncaught
// error is written to the function log in full. Only the error code is logged.
export const privateHandler = (name, handler) => async (...args) => {
  try {
    return await handler(...args);
  } catch (error) {
    if (error?.name === 'AuthError' && error.status === 403) {
      return Response.json({ error: 'This request could not be verified. Please reload the page and try again.' }, { status: 403, headers });
    }
    if (error?.name === 'AccountDeletedError') {
      return Response.json({ error: 'Please log in to continue.' }, { status: 401, headers });
    }
    console.error(`${name} request failed`, /^[0-9A-Z]{5}$/.test(error?.code || '') ? error.code : 'SERVICE_ERROR');
    return Response.json({ error: 'Something went wrong and your request was not completed. Please try again.' }, { status: 500, headers });
  }
};
