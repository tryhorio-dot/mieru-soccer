import type { Workspace } from './workspace';
import { workspaceJa as t } from '../i18n/workspace-ja';
export function installFileHandling(workspace: Workspace) {
  const browser = window as Window & {
    launchQueue?: {
      setConsumer: (
        callback: (params: { files: FileSystemFileHandle[] }) => Promise<void>,
      ) => void;
    };
  };
  browser.launchQueue?.setConsumer(async (params) => {
    try {
      await workspace.waitUntilReady();
      for (const handle of params.files)
        await workspace.importFile(await handle.getFile());
      location.hash = 'board';
    } catch {
      workspace.report(t.importError);
    }
  });
}
