'use strict';

const chatbotSvc = require('../services/chatbot.service');
const { successResponse } = require('../utils/response');

/**
 * Nhận webhook từ AI chatbot
 */
const handleWebhook = async (req, res, next) => {
  try {
    const result = await chatbotSvc.handleChatbotWebhook(req.body);

    // Trả về theo chuẩn Dialogflow Fulfillment
    return res.status(200).json({
      fulfillmentText:     result.fulfillmentText,
      fulfillmentMessages: [
        {
          text: {
            text: [result.fulfillmentText],
          },
        },
      ],
      // Thêm data tùy chỉnh
      payload: {
        status: 'success',
        data:   result.data || null,
      },
    });
  } catch (err) { next(err); }
};

/**
 * Lấy lịch sử chat theo session
 */
const getChatHistory = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const history = await chatbotSvc.getChatHistory(sessionId);
    return successResponse(res, 'Lấy lịch sử chat thành công', history);
  } catch (err) { next(err); }
};

module.exports = { handleWebhook, getChatHistory };
