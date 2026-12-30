var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/adapters/kids.js
var kids_exports = {};
__export(kids_exports, {
  createKidsTransport: () => createKidsTransport
});
module.exports = __toCommonJS(kids_exports);
var import_antd = require("antd");
function createKidsTransport({ baseUrl, getAuthHeaders, onError } = {}) {
  if (!baseUrl || typeof getAuthHeaders !== "function") {
    throw new Error("createKidsTransport needs { baseUrl, getAuthHeaders }");
  }
  const recentToasts = /* @__PURE__ */ new Map();
  const toastError = onError || ((text) => {
    const now = Date.now();
    const last = recentToasts.get(text) || 0;
    if (now - last < 5e3) return;
    recentToasts.set(text, now);
    import_antd.message.error(text, 4);
  });
  const headersFor = async (opts) => ({ "Content-Type": "application/json", ...await getAuthHeaders(opts) });
  async function request(path, { method = "GET", body, silent = false } = {}) {
    let res;
    try {
      const headers = await headersFor();
      res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== void 0 ? JSON.stringify(body) : void 0
      });
    } catch (networkErr) {
      if (!silent) toastError("Network error \u2014 the KIDS server is unreachable.");
      throw networkErr;
    }
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      const text = payload.error || `Request failed (${res.status})`;
      if (!silent) toastError(text);
      const err = new Error(text);
      err.status = res.status;
      throw err;
    }
    return res.json().catch(() => ({}));
  }
  let configCache = null;
  return {
    /** What the widget needs to know: landing project, transcription, labels. */
    async fetchFeedbackConfig({ force = false } = {}) {
      if (configCache && !force) return configCache;
      configCache = await request("/feedback/config", { silent: true });
      return configCache;
    },
    /** Create the report + ticket. Returns { id, ticketKey, project }. */
    submitFeedback(payload) {
      return request("/feedback", { method: "POST", body: payload });
    },
    /** After the uploads: context comment + AI triage. */
    finalizeFeedback(id) {
      return request(`/feedback/${id}/finalize`, { method: "POST", silent: true });
    },
    fetchMyFeedback() {
      return request("/feedback/mine", { silent: true });
    },
    /** Staff: move a report to another triage state. Toasts and rejects on failure. */
    updateFeedbackState(id, state) {
      return request(`/feedback/${id}/state`, { method: "PATCH", body: { state } });
    },
    /** Staff: (un)assign the report's ticket; assigneeId null unassigns. Toasts and rejects on failure. */
    updateTicketAssignee(ticketKey, assigneeId) {
      return request(`/agile/tickets/${encodeURIComponent(ticketKey)}`, { method: "PATCH", body: { assigneeId: assigneeId != null ? assigneeId : null } });
    },
    /**
     * Audio → text. Resolves { text, provider } or { unavailable: true }.
     * Sent once: after a lost answer the recording may well have arrived, so
     * sending it again is the person's choice. `signal` cancels it, also
     * before it has left.
     */
    async transcribeAudio(blob, { filename = "voice.webm", language = "en", signal } = {}) {
      const headers = await headersFor({ freshToken: true });
      delete headers["Content-Type"];
      const form = new FormData();
      form.append("audio", blob, filename);
      form.append("language", language);
      let res;
      try {
        res = await fetch(`${baseUrl}/feedback/transcribe`, { method: "POST", headers, body: form, signal });
      } catch (err) {
        if (signal == null ? void 0 : signal.aborted) throw err;
        throw new Error("the transcription service could not be reached");
      }
      const body = await res.json().catch(() => ({}));
      if (res.status === 503 && body.unavailable) return { unavailable: true, error: body.error };
      if (!res.ok) throw new Error(body.error || `Transcription failed (${res.status})`);
      return body;
    },
    /** Upload one file to the report's ticket (presign → S3 → register). */
    async uploadFeedbackFile(ticketKey, file) {
      const key = encodeURIComponent(ticketKey);
      const { uploadUrl, s3Key } = await request(
        `/agile/tickets/${key}/attachments/presign`,
        { method: "POST", body: { filename: file.name, contentType: file.type || "application/octet-stream" } }
      );
      const put = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file
      });
      if (!put.ok) throw new Error(`S3 upload failed (${put.status})`);
      return request(`/agile/tickets/${key}/attachments`, {
        method: "POST",
        body: { s3Key, filename: file.name, contentType: file.type, sizeBytes: file.size }
      });
    }
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  createKidsTransport
});
//# sourceMappingURL=kids.cjs.map