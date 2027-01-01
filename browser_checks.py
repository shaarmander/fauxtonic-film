"""Offline browser checks with the app's Content Security Policy enforced."""
from time import monotonic


def wait_for_state(page, expression, timeout=60_000):
    # Playwright's wait_for_function uses eval in the document and violates
    # our script-src. Evaluate trusted test expressions via DevTools instead.
    deadline = monotonic() + timeout / 1000
    while not page.evaluate(f"Boolean({expression})"):
        if monotonic() >= deadline:
            raise TimeoutError(f"Browser state timed out: {expression}")
        page.wait_for_timeout(35)
