import React, { useState } from 'react';
import ForgeReconciler, { Box, Stack, Tab, TabList, TabPanel, Tabs, Text, useProductContext } from '@forge/react';
import { ImportTab } from './ImportTab';
import { OverviewTab } from './OverviewTab';
import { SettingsTab } from './SettingsTab';
import { SignalsTab } from './SignalsTab';

/**
 * FieldSignal project page (Jira project tab).
 * Tabs: Overview, Quality Signals, Data Import, Settings (docs/06_UX_AND_USER_JOURNEYS.md; Overview added 15 December 2026).
 * Built with Forge UI Kit, which renders Atlassian Design System components natively.
 */
const App = () => {
  const context = useProductContext();
  // Bumped whenever imported data changes, so the Signals tab reloads.
  const [dataVersion, setDataVersion] = useState(0);
  // Bumped whenever Settings are saved, so the Data Import tab re-reads the approved space.
  const [configVersion, setConfigVersion] = useState(0);
  // undefined while Jira is still supplying the page context; null when the page has no project.
  const projectKey: string | null | undefined = context === undefined ? undefined : (context.extension?.project?.key ?? null);

  return (
    <Box padding="space.200">
      <Stack space="space.200">
        <Text>Quality signals from complaint records, with the evidence behind each one.</Text>
        <Tabs id="fieldsignal-tabs">
          <TabList>
            <Tab>Quality Signals</Tab>
            <Tab>Overview</Tab>
            <Tab>Data Import</Tab>
            <Tab>Settings</Tab>
          </TabList>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <SignalsTab
                refreshKey={dataVersion}
                siteUrl={context?.siteUrl ?? ''}
                projectKey={projectKey ?? null}
                onDemoSetup={() => {
                  setDataVersion((v) => v + 1);
                  setConfigVersion((v) => v + 1);
                }}
              />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <OverviewTab
                refreshKey={dataVersion}
                projectKey={projectKey ?? null}
                onDemoSetup={() => {
                  setDataVersion((v) => v + 1);
                  setConfigVersion((v) => v + 1);
                }}
              />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <ImportTab
                onDataChanged={() => setDataVersion((v) => v + 1)}
                onConfigChanged={() => setConfigVersion((v) => v + 1)}
                projectKey={projectKey}
                configVersion={configVersion}
                dataVersion={dataVersion}
              />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.200">
              <SettingsTab currentProjectKey={projectKey} onSaved={() => setConfigVersion((v) => v + 1)} />
            </Box>
          </TabPanel>
        </Tabs>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
