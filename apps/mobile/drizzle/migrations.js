// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_young_dark_phoenix.sql';
import m0001 from './0001_concerned_betty_ross.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001
    }
  }
  