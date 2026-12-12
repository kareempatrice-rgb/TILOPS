// TIL Ops: saves backups into YOUR Google Drive, in a folder called "TIL Ops Backups".
// Paste this into a new Google Apps Script project (see the setup steps), then deploy it as a web app.

var FOLDER_NAME = 'TIL Ops Backups';

// Opening the web app address in a browser shows this, so you can check the deployment works.
function doGet() {
  var hasSecret = !!PropertiesService.getScriptProperties().getProperty('SECRET');
  return reply({ ok: true, message: 'TIL Ops Backup is running.', secretSet: hasSecret, folder: getFolder(FOLDER_NAME).getName() });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || req.secret !== secret) return reply({ ok: false, error: 'Wrong secret.' });
    var folder = getFolder(req.folder || FOLDER_NAME);
    if (req.shareWith) {
      var viewers = folder.getViewers().map(function (u) { return u.getEmail().toLowerCase(); });
      req.shareWith.split(/[,;\s]+/).filter(String).forEach(function (email) {
        if (viewers.indexOf(email.toLowerCase()) < 0) { try { folder.addViewer(email); } catch (x) {} }
      });
    }
    var saved = (req.files || []).map(function (f) {
      var old = folder.getFilesByName(f.name);
      while (old.hasNext()) old.next().setTrashed(true); // the same month replaces its earlier copy
      var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(f.base64), f.mimeType, f.name));
      return { name: f.name, url: file.getUrl() };
    });
    return reply({ ok: true, folder: folder.getUrl(), files: saved });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function getFolder(name) {
  var it = DriveApp.getFoldersByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFolder(name);
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Run this once from the editor to give the script permission and create the folder.
function setup() {
  Logger.log('Backups folder: ' + getFolder(FOLDER_NAME).getUrl());
}
