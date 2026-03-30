/**
 * JSON Reporter — structured machine-readable output.
 */

class JSONReporter {
  report(results) {
    const installed = results.filter(r => r.installed);
    const notFound = results.filter(r => !r.installed);

    const output = {
      scanTime: new Date().toISOString(),
      summary: {
        total: results.length,
        installed: installed.length,
        notFound: notFound.length
      },
      frameworks: results.map(r => ({
        name: r.name,
        displayName: r.displayName,
        description: r.description,
        language: r.language,
        website: r.website,
        installed: r.installed,
        version: r.version,
        paths: {
          rootDir: r.rootDir,
          rootDirExists: r.rootDirExists,
          configFile: r.configFile,
          configFileExists: r.configFileExists,
          workspaceDir: r.workspaceDir,
          workspaceDirExists: r.workspaceDirExists,
          binaryPath: r.binaryPath
        },
        config: r.configHighlights,
        roleFiles: (r.roleFiles || []).map(rf => ({
          name: rf.name,
          path: rf.path,
          size: rf.size,
          preview: rf.preview
        })),
        additional: r.additional
      }))
    };

    console.log(JSON.stringify(output, null, 2));
  }
}

module.exports = JSONReporter;
