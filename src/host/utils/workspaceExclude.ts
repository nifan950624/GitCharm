import * as vscode from 'vscode';
import {
  mergeExcludeConfigs,
  type RepoSearchExcludeScope,
  type SearchExcludeConfig,
} from './searchExclude';

/**
 * Resolves the unified VS Code exclude rules (`files.exclude` inherited and overridden by
 * `search.exclude`) and their evaluation root for a given path/repository.
 */
export function resolveWorkspaceExcludeScope(targetPath: string): RepoSearchExcludeScope {
  const scopeUri = vscode.Uri.file(targetPath);
  const folder = vscode.workspace.getWorkspaceFolder(scopeUri);
  const configUri = folder?.uri ?? scopeUri;
  const baseDir = folder?.uri.fsPath ?? targetPath;
  const filesExclude = vscode.workspace.getConfiguration('files', configUri).get<SearchExcludeConfig>('exclude');
  const searchExclude = vscode.workspace.getConfiguration('search', configUri).get<SearchExcludeConfig>('exclude');
  return {
    baseDir,
    config: mergeExcludeConfigs(filesExclude, searchExclude),
  };
}

/** True when a VS Code configuration change affects the unified exclude settings. */
export function affectsWorkspaceExcludeConfig(e: vscode.ConfigurationChangeEvent): boolean {
  return e.affectsConfiguration('files.exclude') || e.affectsConfiguration('search.exclude');
}
