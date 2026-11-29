'use strict';

/**
 * AI PROXY ROUTE — /api/ai/*
 *
 * Proxies requests from BE to the Python AI Service (FastAPI on port 8000)
 * This allows the FE to talk to AI through the same BE origin (avoiding CORS issues)
 */

const router = require('express').Router();
const http = require('http');
const https = require('https');

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';

/**
 * Generic proxy function
 */
async function proxyToAI(req, res, path, method = 'POST', body = null) {
  const url = new URL(`${AI_SERVICE_URL}${path}`);

  return new Promise((resolve, reject) => {
    const protocol = url.protocol === 'https:' ? https : http;
    const options = {
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      timeout: 60000, // 60s timeout for AI responses
    };

    const proxyReq = protocol.request(options, (proxyRes) => {
      let data = '';
      proxyRes.on('data', (chunk) => { data += chunk; });
      proxyRes.on('end', () => {
        if (res.headersSent) return resolve();
        try {
          const parsed = JSON.parse(data);
          res.status(proxyRes.statusCode || 200).json(parsed);
          resolve();
        } catch (e) {
          res.status(200).json({ reply: data, model: 'ai-proxy' });
          resolve();
        }
      });
    });

    proxyReq.on('error', (err) => {
      if (res.headersSent) return resolve();
      console.error('[AI Proxy] Connection error:', err.message);
      // Fallback response when AI service is down
      res.status(200).json({
        reply: 'Xin lỗi, dịch vụ AI đang khởi động. Vui lòng thử lại sau ít giây hoặc gọi **1800-6868** để được hỗ trợ! 📞',
        model: 'fallback',
        session_id: req.body?.session_id || `sess_${Date.now()}`,
        sources: [],
      });
      resolve();
    });

    proxyReq.on('timeout', () => {
      proxyReq.destroy();
      if (res.headersSent) return resolve();
      res.status(200).json({
        reply: 'Phản hồi mất quá nhiều thời gian. Vui lòng thử lại hoặc gọi **1800-6868**! 📞',
        model: 'timeout-fallback',
        session_id: req.body?.session_id || `sess_${Date.now()}`,
        sources: [],
      });
      resolve();
    });

    if (body) {
      const bodyStr = JSON.stringify(body);
      proxyReq.setHeader('Content-Length', Buffer.byteLength(bodyStr));
      proxyReq.write(bodyStr);
    }

    proxyReq.end();
  });
}

// ─── POST /api/ai/chat ────────────────────────────────────────────────────────
router.post('/chat', async (req, res) => {
  try {
    const { message, session_id, sessionId, history = [], user_id } = req.body;
    const effectiveSessionId = session_id || sessionId;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'message is required' });
    }

    await proxyToAI(req, res, '/chat', 'POST', {
      message: message.trim(),
      session_id: effectiveSessionId,
      history,
      user_id,
    });

    // Also save to chat_history (fire-and-forget)
    try {
      const { ChatHistory } = require('../models');
      const sessionId = session_id || `SESS-${Date.now()}-${Math.random().toString(36).substr(2, 7).toUpperCase()}`;
      await ChatHistory.bulkCreate([
        { user_id: user_id || null, session_id: sessionId, sender_type: 'USER', message: message.trim() },
      ]);
    } catch (dbErr) {
      // Non-critical: don't fail the request if history save fails
      console.warn('[AI Chat] Failed to save to chat_history:', dbErr.message);
    }
  } catch (err) {
    console.error('[/api/ai/chat] Error:', err.message);
    res.status(200).json({
      reply: 'Có lỗi xảy ra. Vui lòng thử lại sau hoặc gọi 1800-6868.',
      model: 'error-fallback',
      session_id: req.body?.session_id || `sess_${Date.now()}`,
      sources: [],
    });
  }
});

// ─── GET /api/ai/health ───────────────────────────────────────────────────────
router.get('/health', async (req, res) => {
  await proxyToAI(req, res, '/health', 'GET');
});

// ─── GET /api/ai/stats ────────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  await proxyToAI(req, res, '/knowledge/stats', 'GET');
});

// ─── GET /api/ai/llm-status ───────────────────────────────────────────────────
router.get('/llm-status', async (req, res) => {
  await proxyToAI(req, res, '/llm/status', 'GET');
});

// ─── POST /api/ai/knowledge/upload ────────────────────────────────────────────
// Note: File upload must be forwarded differently; use direct AI URL from admin FE
router.post('/knowledge/reload', async (req, res) => {
  await proxyToAI(req, res, '/knowledge/reload-db', 'POST', {});
});

// ─── POST /api/ai/knowledge/add ───────────────────────────────────────────────
router.post('/knowledge/add', async (req, res) => {
  await proxyToAI(req, res, '/knowledge/add', 'POST', req.body);
});

// ─── Document Files Management (RAG) ──────────────────────────────────────────
router.get('/documents', async (req, res) => {
  await proxyToAI(req, res, '/knowledge/documents', 'GET');
});

router.get('/documents/:filename', async (req, res) => {
  const enc = encodeURIComponent(req.params.filename);
  await proxyToAI(req, res, `/knowledge/documents/${enc}`, 'GET');
});

router.post('/documents', async (req, res) => {
  await proxyToAI(req, res, '/knowledge/documents', 'POST', req.body);
});

router.put('/documents/:filename', async (req, res) => {
  const enc = encodeURIComponent(req.params.filename);
  await proxyToAI(req, res, `/knowledge/documents/${enc}`, 'PUT', req.body);
});

router.delete('/documents/:filename', async (req, res) => {
  const enc = encodeURIComponent(req.params.filename);
  await proxyToAI(req, res, `/knowledge/documents/${enc}`, 'DELETE');
});

router.post('/reindex', async (req, res) => {
  await proxyToAI(req, res, '/knowledge/reindex', 'POST', {});
});

// ─── DELETE /api/ai/session/:id ───────────────────────────────────────────────
router.delete('/session/:sessionId', async (req, res) => {
  const url = `/sessions/${req.params.sessionId}`;
  await proxyToAI(req, res, url, 'DELETE');
});

module.exports = router;
