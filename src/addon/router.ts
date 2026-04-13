import { Router } from 'express';
import { addonAuth } from './middleware.js';
import { homepage } from './handlers/homepage.js';
import { rulesList, ruleToggle } from './handlers/rulesList.js';
import { ruleForm, ruleSave } from './handlers/ruleForm.js';
import { ruleDeleteConfirm, ruleDelete } from './handlers/ruleDelete.js';
import { ruleTestForm, ruleTestRun } from './handlers/ruleTest.js';
import { contextual } from './handlers/contextual.js';
import { activityList } from './handlers/activityList.js';
import { guide } from './handlers/guide.js';

const router = Router();

// All add-on endpoints use Google ID token auth
router.use(addonAuth);

// Homepage trigger
router.post('/homepage', homepage);

// Rules
router.post('/rules', rulesList);
router.post('/rules/toggle', ruleToggle);
router.post('/rules/form', ruleForm);
router.post('/rules/save', ruleSave);
router.post('/rules/delete-confirm', ruleDeleteConfirm);
router.post('/rules/delete', ruleDelete);
router.post('/rules/test', ruleTestForm);
router.post('/rules/test-run', ruleTestRun);

// Activity log
router.post('/activity', activityList);

// Guide
router.post('/guide', guide);

// Contextual trigger (email view)
router.post('/contextual', contextual);

export default router;
