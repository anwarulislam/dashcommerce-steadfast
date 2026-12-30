// EmDash parses POST bodies before dispatch and intentionally guards the
// request readers even when bodyUsed is false. Rehydrate only parsed JSON.
export function parsedRequest({ request, input }) {
  return new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: JSON.stringify(input ?? {}),
  });
}
