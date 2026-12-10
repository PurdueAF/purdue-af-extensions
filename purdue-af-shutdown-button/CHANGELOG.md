# Changelog

<!-- <START NEW CHANGELOG ENTRY> -->

## 0.3.0

Shut Down stops the session after one confirmation, with no error dialogs
after it.

The Hub deletes the pod before it answers the stop request, so the proxy
answered the button's request with a 503 even when the stop worked. The
button reported "Could not stop the session", and the Lab page, left open on
a stopped server, raised further errors from extensions still polling it.

- A 503 from the proxy, a 424 from the Hub or a dropped connection counts as
  a stop under way. Only an answer from the server extension itself is
  reported as a failure.
- After the stop, the page goes to the Hub home page instead of opening a
  dialog.
- When documents have unsaved changes, the confirmation lists them and offers
  to save or discard them before stopping.

## 0.2.0

The button now asks JupyterHub to stop the session, instead of shutting the
local Jupyter server down.

Shutting the server down told the Hub nothing: it kept the pod running and
still reported the session as healthy, while nothing answered on it. The user
got a 503 and a session that could not be used and never went away.

- Adds a server extension exposing `POST purdue-af-shutdown-button/stop`, which
  calls `DELETE /hub/api/users/<user>/server` with the session's own token. The
  browser cannot make that call: JupyterHub scopes its `_xsrf` cookie to
  `/hub/`, so a page at `/user/<name>/` cannot read the token it would have to
  send.
- A failed stop now reports what went wrong and links to the Hub control panel,
  rather than a dialog claiming success.
- Sets `skipLibCheck`, without which the package could not be built at all
  against current `@types/node`.

Requires the Hub to grant `delete:servers!server` to the `server` role.


