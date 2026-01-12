
/**
 * InvenGo Dashboard Backend - Unified Google Apps Script
 */

const CONFIG = {
  // รหัส Spreadsheet ID (ตรวจสอบให้แน่ใจว่ารหัสนี้ถูกต้องสำหรับไฟล์ของคุณ)
  SPREADSHEET_ID: "1iWtxNmi3ma2EuUyA45sSk64-DDP8mKLaYXHpPnUUiEI",
  SHEET_NAME_PM_UPS: "Record_UPS",
  SHEET_NAME_INFO_UPS: "Information_UPS",
  SHEET_NAME_AREA_REF: "Area_ref"
};

/**
 * เชื่อมต่อกับ Spreadsheet
 */
function getSS() {
  try {
    const activeSS = SpreadsheetApp.getActiveSpreadsheet();
    if (activeSS && activeSS.getId()) return activeSS;
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  } catch (e) {
    try {
      return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    } catch (err) {
      throw new Error("ไม่สามารถเชื่อมต่อ Spreadsheet ได้: " + err.toString());
    }
  }
}

function doGet(e) { return handleRequest(e); }
function doPost(e) { return handleRequest(e); }

function handleRequest(e) {
  var lock = LockService.getScriptLock();
  try {
    // ล็อคการทำงาน 15 วินาทีเพื่อป้องกันข้อมูลเขียนทับกันกรณีบันทึกพร้อมกันหลายคน
    lock.tryLock(15000); 
    if (!e || !e.parameter) return createJsonResponse({ success: false, error: "No parameters provided" });

    const action = e.parameter.action;

    switch (action) {
      case 'getData':
        return handleGetData(e);
      case 'getAreaData':
        return handleGetAreaData();
      case 'getUpsData':
        return handleGetUpsData();
      case 'getUpsLocations':
        return getUpsLocations();
      case 'createPmUpsEntry':
        return handleCreatePmUpsEntry(e);
      case 'createPmAc450Entry':
        return handleCreatePmAc450Entry(e);
      case 'createStockEntry':
      case 'createNpp11CustomerEntry':
      case 'createSupconStockEntry':
        return handleCreateFormEntry(e);
      default:
        return createJsonResponse({ success: false, error: "Invalid Action: " + action });
    }
  } catch (error) {
    return createJsonResponse({ success: false, error: error.toString() });
  } finally {
    lock.releaseLock();
  }
}

/**
 * ค้นหาข้อมูลตามหัวตาราง (Helper)
 */
function getValueByHeader(header, params) {
  const h = header.trim();
  if (params[h] !== undefined) return params[h];
  const lowerH = h.toLowerCase();
  for (let key in params) {
    if (key.toLowerCase() === lowerH) return params[key];
  }
  return ""; 
}

function handleGetData(e) {
  var ss = getSS();
  var type = e.parameter.type;
  var area = e.parameter.area;
  var sheetName = '';
  
  if (type === 'pm_ac450') sheetName = 'PM AC450 Controller';
  else if (type === 'pm_operator') sheetName = 'PM Operator Workplace';
  else if (type === 'pm_800xa') sheetName = 'PM 800xA Server';
  else if (type === 'pm_ups') sheetName = CONFIG.SHEET_NAME_PM_UPS;
  else if (type === 'equipment') {
    if (area === 'Pulp 2') sheetName = 'Pulp 2 Equipment';
    else if (area === 'NPP11') sheetName = 'NPP11 Equipment';
    else if (area === 'E/WTP') sheetName = 'E_WTP Equipment';
    else sheetName = 'Equipment';
  } else {
    if (area === 'Pulp 2') sheetName = 'Pulp 2 Customerinfor';
    else if (area === 'NPP11') sheetName = 'NPP11 Customerinfor';
    else if (area === 'E/WTP') {
      sheetName = (type === 'stock_supcon') ? 'ETP2A Customerinfor' : 'EWTP Customerinfor';
    }
  }
  
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return createJsonResponse({ success: false, error: 'Sheet not found: ' + sheetName });
  
  var data = sheet.getDataRange().getDisplayValues();
  return createJsonResponse({ success: true, data: data });
}

function handleGetUpsData() {
  const ss = getSS();
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME_INFO_UPS);
  if (!sheet) return createJsonResponse({ success: false, error: "Information_UPS not found" });

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return createJsonResponse({ success: true, data: [] });

  const values = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
  const data = [];
  let lastLoc = "";
  let lastTag = "";

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    let loc = String(row[0] || '').trim();
    let tag = String(row[1] || '').trim();
    const box = String(row[2] || '').trim();
    const upsTag = String(row[3] || '').trim();
    const upsBand = String(row[4] || '').trim();
    const upsModel = String(row[5] || '').trim();
    const serial = String(row[6] || '').trim();
    
    if (loc.toLowerCase() === 'location') continue;

    if (loc !== "") {
      lastLoc = loc;
      lastTag = tag;
    } else if (lastLoc !== "" && (box !== "" || upsTag !== "")) {
      loc = lastLoc;
      if (tag === "") tag = lastTag;
    }

    if (loc !== "") {
      data.push({
        location: loc,
        tagname: tag,
        powerBox: box,
        upsTagname: upsTag,
        upsBand: upsBand,
        upsModel: upsModel,
        serialNumber: serial
      });
    }
  }
  return createJsonResponse({ success: true, data: data });
}

function getUpsLocations() {
  const ss = getSS();
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME_INFO_UPS);
  if (!sheet) return createJsonResponse({ success: false, error: "Information_UPS not found" });
  
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return createJsonResponse({ success: true, data: [] });

  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  const unique = [...new Set(
    values.flat()
      .map(v => String(v).trim())
      .filter(v => v !== "" && v.toLowerCase() !== 'location')
  )];
  
  return createJsonResponse({ success: true, data: unique });
}

function handleGetAreaData() {
  var ss = getSS();
  var sheet = ss.getSheetByName(CONFIG.SHEET_NAME_AREA_REF);
  if (!sheet) return createJsonResponse({ success: false, error: "Area_ref not found" });
  return createJsonResponse({ success: true, data: sheet.getDataRange().getValues() });
}

function handleCreateFormEntry(e) {
  var ss = getSS();
  var sheetName = e.parameter.sheetName;
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return createJsonResponse({ success: false, error: "Sheet not found" });
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var newRow = headers.map(function(h, i) {
    var lower = h.toLowerCase().trim();
    if (i === 7 || lower === 'record by') return e.parameter.recordBy;
    switch(lower) {
      case 'date': return e.parameter.date;
      case 'equipment': return e.parameter.equipment;
      case 'model': return e.parameter.model;
      case 'number': return e.parameter.number;
      case 'add / use': return e.parameter.addOrUse;
      case 'status': return e.parameter.status;
      default: return "";
    }
  });
  sheet.appendRow(newRow);
  return createJsonResponse({ success: true });
}

function handleCreatePmUpsEntry(e) {
  const ss = getSS();
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME_PM_UPS);
  if (!sheet) return createJsonResponse({ success: false, error: "Sheet not found" });
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const params = e.parameter;
  const newRow = headers.map(h => getValueByHeader(h, params));
  sheet.appendRow(newRow);
  return createJsonResponse({ success: true });
}

/**
 * ฟังก์ชันบันทึกข้อมูล PM AC450 Controller พร้อมจัดรูปแบบวันที่ใน Sheet อัตโนมัติ
 */
function handleCreatePmAc450Entry(e) {
  var ss = getSS();
  var sheetName = 'PM AC450 Controller';
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return createJsonResponse({ success: false, error: "Sheet not found" });
  
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var params = e.parameter;
  
  // สร้างข้อมูลแถวใหม่โดยอิงจากพารามิเตอร์ที่ส่งมา
  var newRow = headers.map(function(h) {
    return params[h] || "";
  });
  
  // บันทึกแถวข้อมูลลงใน Sheet
  sheet.appendRow(newRow);
  
  // ตรวจหาคอลัมน์วันที่เพื่อจัดรูปแบบ (Format) ให้เป็น dd/MM/yyyy อัตโนมัติ
  var lastRow = sheet.getLastRow();
  for (var i = 0; i < headers.length; i++) {
    var hLower = headers[i].toLowerCase().trim();
    if (hLower === 'date' || hLower === 'วันที่' || hLower.includes('date/')) {
      // บังคับการจัดรูปแบบช่องวันที่ในแถวที่เพิ่งเพิ่มใหม่ให้เป็น dd/MM/yyyy
      sheet.getRange(lastRow, i + 1).setNumberFormat('dd/MM/yyyy');
    }
  }
  
  return createJsonResponse({ success: true });
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
