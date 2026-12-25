// Last stop for anything a route throws. The details go to the log, not the browser.
export function errorHandler(err, req, res, next) {
    console.error(`[error] ${req.method} ${req.originalUrl.split("?")[0]}`, err);
    if (res.headersSent) return next(err);
    // express.json sets a status for a body it can't read.
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({ success: false, message: "Something went wrong. Try again." });
}
