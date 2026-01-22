function doPost(e) {
  var action = e.parameter.action;
  
  // รองรับการบันทึกข้อมูล
  if (action === 'createPmAc450Entry' || action === 'createPmOwEntry' || action === 'createPmServerEntry') {
    return handleCreateEntry(e);
  }
  
  return ContentService.createTextOutput(JSON.stringify({success: false, error: "Action not found"}))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var action = e.parameter.action;
  
  if (action === 'getData') {
    var type = e.parameter.type;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    
    // กำหนดชื่อชีตตามประเภทข้อมูล
    var sheetName;
    if (type === 'pm_operator') {
      sheetName = "PM OW";
    } else if (type === 'pm_server') {
      sheetName = "PM Server";
    } else {
      sheetName = "PM AC450 Controller";
    }
    
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({success: false, error: "ไม่พบชีต: " + sheetName}))
        .setMimeType(ContentService.MimeType.JSON);
    }
    
    var data = sheet.getDataRange().getDisplayValues();
    return ContentService.createTextOutput(JSON.stringify({success: true, data: data}))
      .setMimeType(ContentService.MimeType.JSON);
  }
  
  if (action === 'getAreaData') {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Area_ref");
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({success: false, error: "Area_ref sheet not found"}))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var data = sheet.getDataRange().getValues();
    return ContentService.createTextOutput(JSON.stringify({success: true, data: data}))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // ดึงข้อมูลอ้างอิงสำหรับหน้า PM OW (ดึงจากชีต OW_ref คอลัมน์ Area, Plant, System, OW)
  if (action === 'getOwRefData') {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("OW_ref");
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({success: false, error: "OW_ref sheet not found"}))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var data = sheet.getDataRange().getValues();
    
    // คาดหวังโครงสร้าง OW_ref: Col A=Area, Col B=Plant, Col C=System, Col D=OW
    var refData = [];
    if (data.length > 1) {
      for (var i = 1; i < data.length; i++) {
        var rowArea = String(data[i][0] || '').trim();
        var rowPlant = String(data[i][1] || '').trim();
        var rowSystem = String(data[i][2] || '').trim();
        var rowOw = String(data[i][3] || '').trim();
        
        if (rowArea || rowPlant || rowSystem || rowOw) {
          refData.push({
            area: rowArea,
            plant: rowPlant,
            system: rowSystem,
            ow: rowOw
          });
        }
      }
    }
    return ContentService.createTextOutput(JSON.stringify({success: true, data: refData}))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // ดึงข้อมูลอ้างอิงสำหรับหน้า PM Server (ดึงจากชีต Server_ref: Area, System, Server, VM)
  if (action === 'getServerRefData') {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Server_ref");
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({success: false, error: "Server_ref sheet not found"}))
        .setMimeType(ContentService.MimeType.JSON);
    }
    var data = sheet.getDataRange().getValues();
    var refData = [];
    if (data.length > 1) {
      for (var i = 1; i < data.length; i++) {
        var area = String(data[i][0] || '').trim();
        var system = String(data[i][1] || '').trim();
        var server = String(data[i][2] || '').trim();
        var vm = String(data[i][3] || '').trim();
        if (area || system || server || vm) {
          refData.push({ area: area, system: system, server: server, vm: vm });
        }
      }
    }
    return ContentService.createTextOutput(JSON.stringify({success: true, data: refData}))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function handleCreateEntry(e) {
  try {
    var action = e.parameter.action;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    
    var sheetName;
    if (action === 'createPmOwEntry') {
      sheetName = "PM OW";
    } else if (action === 'createPmServerEntry') {
      sheetName = "PM Server";
    } else {
      sheetName = "PM AC450 Controller";
    }
    
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) throw new Error("ไม่พบชีตชื่อ '" + sheetName + "'");
    
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var params = e.parameter;
    
    // ปรับปรุงการ Map ข้อมูล: ลองดึงจาก col_x ก่อน ถ้าไม่มีค่อยดึงจากชื่อหัวตาราง
    var newRow = headers.map(function(h, i) {
      var colVal = params['col_' + i];
      if (colVal !== undefined) return colVal;
      
      var headerName = h.toString().trim();
      return params[headerName] || "";
    });

    sheet.appendRow(newRow);
    
    var lastRow = sheet.getLastRow();
    for (var i = 0; i < headers.length; i++) {
      var hLower = headers[i].toLowerCase();
      if (hLower.includes('date') || hLower.includes('วันที่')) {
        sheet.getRange(lastRow, i + 1).setNumberFormat('dd/MM/yyyy');
      }
    }

    return ContentService.createTextOutput(JSON.stringify({success: true}))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({success: false, error: err.toString()}))
      .setMimeType(ContentService.MimeType.JSON);
  }
}