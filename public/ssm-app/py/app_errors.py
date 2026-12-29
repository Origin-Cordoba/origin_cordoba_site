"""What the page is told when something goes wrong.

Problems the person can fix (a wrong setting, a file that is too big) are shown as they
are.  Anything unexpected gets a short, plain message; the full details go to the server
log only, so a public server never shows its internals.
"""


class UserError(ValueError):
    """A problem the person can fix; the message is shown as is."""


def public_message(e):
    """(message, extra) for an exception.  extra['expected'] marks errors that are part
    of normal use and need no stack trace in the log."""
    import ai_cutout
    from tasks import Busy
    if isinstance(e, UserError):
        return str(e), dict(expected=True)
    if isinstance(e, Busy):
        return str(e), dict(expected=True, busy=True)
    if isinstance(e, ai_cutout.NotReady):
        return str(e), dict(expected=True, ai_not_ready=True)
    from werkzeug.exceptions import RequestEntityTooLarge
    if isinstance(e, RequestEntityTooLarge):
        # raised while reading the upload inside a view (the in-browser version reaches the
        # app this way), so the app-wide 413 handler never sees it
        import config
        return (f"That file is larger than {config.MAX_UPLOAD_MB} MB. Use a shorter or smaller "
                "clip."), dict(expected=True)
    if isinstance(e, MemoryError):
        return ("The clip needs more memory than the server has. Try a shorter clip or a "
                "smaller frame height."), dict(expected=True)
    if isinstance(e, ValueError) and str(e):
        # the processing code raises ValueError with plain messages for bad input
        return str(e), dict(expected=True)
    return ("Something went wrong while processing this clip. Try other settings, or a "
            "different clip."), dict(expected=False)
