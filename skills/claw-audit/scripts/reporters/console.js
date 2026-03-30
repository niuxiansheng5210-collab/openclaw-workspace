'use strict';

function ConsoleReporter() {}

ConsoleReporter.prototype.report = function(results) {
  var installed = results.filter(function(r) { return r.installed; });
  var total = results.length;

  console.log('\n========================================================================\n Claw Framework Detection Report\n========================================================================');
  console.log('Scanned ' + total + ' frameworks, ' + installed.length + ' detected\n');

  for (var i = 0; i < results.length; i++) {
    var r = results[i];
    var icon = r.installed ? '[+]' : '[-]';
    console.log('  ' + icon + ' ' + r.displayName);

    if (!r.installed) continue;

    if (r.version) console.log('    Version: ' + r.version);
    if (r.rootDir) console.log('    Root: ' + r.rootDir);
    if (r.binaryPath) console.log('    Binary: ' + r.binaryPath);

    if (r.configHighlights && Object.keys(r.configHighlights).length) {
      console.log('    Config:');
      var cE = Object.entries(r.configHighlights);
      for (var j = 0; j < cE.length; j++) {
        var val = typeof cE[j][1] === 'object' ? JSON.stringify(cE[j][1]) : String(cE[j][1]);
        console.log('      ' + cE[j][0] + ': ' + val);
      }
    }

    if (r.roleFiles && r.roleFiles.length) {
      console.log('    Role files:');
      for (var rk = 0; rk < r.roleFiles.length; rk++) {
        var rf = r.roleFiles[rk];
        console.log('      ' + rf.name + ' (' + rf.size + ')');
      }
    }

    if (r.workspaceDirExists) {
      console.log('    Workspace: ' + r.workspaceDir);
    }

    var skip = ['nature','techStack','features','database','security','pluginSystem','runtime','providers','bootstrapFiles'];
    var aE = Object.entries(r.additional || {});
    for (var ae = 0; ae < aE.length; ae++) {
      if (skip.indexOf(aE[ae][0]) >= 0) continue;
      var av = typeof aE[ae][1] === 'object' ? JSON.stringify(aE[ae][1]) : String(aE[ae][1]);
      console.log('    ' + aE[ae][0] + ': ' + av);
    }
    console.log('');
  }

  console.log('========================================================================\n\n');
};

module.exports = ConsoleReporter;
