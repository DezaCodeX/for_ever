function isSecureWebSocketUrl(url) {
  if (typeof url !== "string" || !/^wss:\/\//i.test(url)) {
    return false;
  }
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.protocol === "wss:" && parsedUrl.hostname.length > 0;
  } catch {
    return false;
  }
}

function isValidCallRoomId(roomId) {
  return typeof roomId === "string" && /^call_[A-Za-z0-9_-]{1,80}$/.test(roomId);
}

module.exports = { isSecureWebSocketUrl, isValidCallRoomId };
