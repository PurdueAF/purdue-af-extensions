import {
  JupyterFrontEnd,
  JupyterFrontEndPlugin
} from '@jupyterlab/application';

import { Dialog, showDialog } from '@jupyterlab/apputils';

import { PageConfig, PathExt, URLExt } from '@jupyterlab/coreutils';

import { DocumentRegistry } from '@jupyterlab/docregistry';

import { ServerConnection } from '@jupyterlab/services';

import { Widget } from '@lumino/widgets';

import '@jupyterlab/application/style/buttons.css';

import '../style/index.css';

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'purdue-af-shutdown-button:plugin',
  description: 'Adds a button that stops the Analysis Facility session',
  autoStart: true,
  activate: (app: JupyterFrontEnd) => {
    console.log('JupyterLab extension purdue-af-shutdown-button is activated!');
    const { commands } = app;
    const namespace = 'jupyterlab-topbar';
    const command = namespace + ':shutdown';

    commands.addCommand(command, {
      label: 'Shut Down',
      caption: 'Shut down user session',
      className: 'jp-RunningSessions-shutdownAll',
      execute: async () => {
        const unsaved = unsavedDocuments(app);
        const result = await showDialog({
          title: 'Shut down Analysis Facility session',
          body:
            unsaved.length > 0
              ? unsavedList(unsaved)
              : 'Warning: unsaved data will be lost!',
          buttons:
            unsaved.length > 0
              ? [
                  Dialog.cancelButton(),
                  Dialog.warnButton({
                    label: 'Discard and Shut Down',
                    actions: ['discard']
                  }),
                  Dialog.okButton({ label: 'Save and Shut Down' })
                ]
              : [
                  Dialog.cancelButton(),
                  Dialog.warnButton({ label: 'Shut Down' })
                ]
        });
        if (!result.button.accept) {
          return;
        }
        if (unsaved.length > 0) {
          if (result.button.actions.includes('discard')) {
            // Clean models release the browser's "Leave site?" prompt.
            unsaved.forEach(({ model }) => (model.dirty = false));
          } else {
            await commands.execute('docmanager:save-all');
            if (unsavedDocuments(app).length > 0) {
              return;
            }
          }
        }
        await stopSession();
      }
    });
  }
};

interface IUnsaved {
  name: string;
  model: DocumentRegistry.IModel;
}

/** Open documents with unsaved changes, one entry per document. */
function unsavedDocuments(app: JupyterFrontEnd): IUnsaved[] {
  const found = new Map<DocumentRegistry.IModel, string>();
  for (const widget of app.shell.widgets('main')) {
    const context = (widget as any).context as
      DocumentRegistry.Context | undefined;
    const model = context?.model;
    if (model && model.dirty && !model.readOnly && !found.has(model)) {
      found.set(model, PathExt.basename(context.path));
    }
  }
  return [...found].map(([model, name]) => ({ model, name }));
}

function unsavedList(unsaved: IUnsaved[]): Widget {
  const body = document.createElement('div');
  const p = document.createElement('p');
  p.textContent = 'These documents have unsaved changes:';
  const list = document.createElement('ul');
  for (const { name } of unsaved) {
    const item = document.createElement('li');
    item.textContent = name;
    list.appendChild(item);
  }
  body.appendChild(p);
  body.appendChild(list);
  return new Widget({ node: body });
}

function hubHomeURL(): string {
  const prefix = PageConfig.getOption('hubPrefix') || '/hub/';
  return URLExt.join(
    PageConfig.getOption('hubHost') || window.location.origin,
    prefix,
    'home'
  );
}

/**
 * Ask the Hub to stop the session, via this server's own endpoint, then leave
 * for the Hub home page.
 *
 * The Hub deletes the pod before it answers, so the reply to a stop that
 * worked usually never arrives: the proxy answers 503 once the route is gone,
 * the Hub answers 424 once the server is, and a connection cut mid-reply
 * surfaces as a NetworkError. Only an answer from the server extension itself
 * (403, 501, 502) means the stop was refused.
 */
async function stopSession(): Promise<void> {
  const settings = ServerConnection.makeSettings();
  const url = URLExt.join(
    settings.baseUrl,
    'purdue-af-shutdown-button',
    'stop'
  );
  let failure: string | null = null;
  try {
    const response = await ServerConnection.makeRequest(
      url,
      { method: 'POST' },
      settings
    );
    if (!response.ok && !SERVER_GONE.has(response.status)) {
      failure = await errorMessage(response);
    }
  } catch (error) {
    if (!(error instanceof ServerConnection.NetworkError)) {
      failure = error instanceof Error ? error.message : String(error);
    }
  }
  if (failure === null) {
    window.location.assign(hubHomeURL());
    return;
  }

  const body = document.createElement('div');
  const p = document.createElement('p');
  p.textContent = 'The session could not be stopped: ' + failure;
  const link = document.createElement('a');
  link.href = hubHomeURL();
  link.textContent = 'Stop it from the hub control panel.';
  link.style.color = 'var(--jp-content-link-color)';
  body.appendChild(p);
  body.appendChild(link);
  void showDialog({
    title: 'Could not stop the session',
    body: new Widget({ node: body }),
    buttons: [Dialog.okButton()]
  });
}

/** Statuses that mean this server is already gone: the proxy's and the Hub's. */
const SERVER_GONE = new Set([503, 424]);

async function errorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (data && data.message) {
      return data.message;
    }
  } catch {
    // Not JSON: fall back to the status.
  }
  return `${response.status} ${response.statusText}`;
}

export default plugin;
