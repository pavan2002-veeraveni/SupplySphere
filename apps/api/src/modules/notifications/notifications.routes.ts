import { Router } from 'express';
import { dbStore } from '../../database/store.js';
import { authenticationMiddleware } from '../../middleware/authentication.middleware.js';
import { notFound } from '../../utils/errors.js';
import { param } from '../../utils/request.js';
import { sendSuccess } from '../../utils/response.js';

export const notificationsRouter = Router();
notificationsRouter.use(authenticationMiddleware);

notificationsRouter.get('/', (req, res) => {
  const list = dbStore.data.notifications.filter((n) => n.organizationId === req.user!.organizationId);
  sendSuccess(req, res, list, 'Notifications retrieved');
});

notificationsRouter.post('/:id/read', (req, res, next) => {
  const notifId = param(req, 'id');
  const notif = dbStore.data.notifications.find(
    (n) => n.id === notifId && n.organizationId === req.user!.organizationId,
  );
  if (!notif) {
    next(notFound('Notification'));
    return;
  }
  notif.read = true;
  sendSuccess(req, res, notif, 'Notification marked as read');
});
