// -----------------------------------------------------------------------------
// Manifest actions (manifest `actions`): buttons of the Configuration screen.
// The resolved multi-language message is displayed under the button; a thrown
// error is displayed too.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { summaryMessage } from './monitor.js';

const logger = createLogger({ name: 'actions' });

export const ACTIONS = {
  // Check the tokens right away, with the saved configuration.
  async test_connection(gladys, { config, monitor }) {
    logger.info('Action test_connection');
    return summaryMessage(await monitor.refresh(config));
  },
};
