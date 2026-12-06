import express from 'express';
import { createApp } from './create-app.js';

const app: express.Express = createApp();
export = app;
