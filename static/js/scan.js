(function () {
  var overlay = null;

  function T(key, fb) {
    try {
      if (typeof t === "function") {
        var v = t(key);
        if (v && v !== key) return v;
      }
    } catch (e) {}
    return fb;
  }

  function scanB64ToU8(b64) {
    var raw = atob(b64);
    var u8 = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
    return u8;
  }

  // 返回对象=成功；null=内容无效；undefined=二维码版本较新（缺少解压能力）
  function decodeText(text) {
    if (!text) return null;
    try {
      if (text.indexOf("CL1:") === 0) {
        return JSON.parse(new TextDecoder().decode(scanB64ToU8(text.slice(4))));
      }
      if (text.indexOf("CL2:") === 0) {
        if (!window.pako || typeof pako.ungzip !== "function") return undefined;
        return JSON.parse(new TextDecoder().decode(pako.ungzip(scanB64ToU8(text.slice(4)))));
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  function close() {
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
  }

  function deliver(text, statusEl) {
    var obj = decodeText(text);
    if (obj === undefined) {
      statusEl.textContent = T("scandlg.ver_new", "二维码版本较新，请更新到最新版后再扫描");
      statusEl.style.color = "#ff5b6e";
      return;
    }
    if (!obj) {
      statusEl.textContent = T("scandlg.invalid", "二维码内容无效");
      statusEl.style.color = "#ff5b6e";
      return;
    }
    close();
    if (typeof window.__importScannedCircuit === "function") {
      window.__importScannedCircuit(obj);
    }
  }

  function decodeImage(file, statusEl) {
    if (window.__SCAN_SERVER_SIDE) {
      var rd = new FileReader();
      rd.onload = function () {
        fetch("/api/scan_qr", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: rd.result })
        }).then(function (r) { return r.json(); }).then(function (j) {
          if (j && j.ok && j.text) {
            deliver(j.text, statusEl);
          } else {
            statusEl.textContent = (j && j.error === "no_code")
              ? T("scandlg.no_code", "未识别到二维码")
              : T("scandlg.decode_fail", "解码失败");
            statusEl.style.color = "#ff5b6e";
          }
        }).catch(function () {
          statusEl.textContent = T("scandlg.svc_unavailable", "解码服务不可用");
          statusEl.style.color = "#ff5b6e";
        });
      };
      rd.readAsDataURL(file);
      return;
    }
    var img = new Image();
    img.onload = function () {
      var scales = [1, 2, 3, 0.7];
      for (var si = 0; si < scales.length; si++) {
        var s = scales[si];
        var w = Math.round(img.naturalWidth * s);
        var h = Math.round(img.naturalHeight * s);
        if (w > 2400 || h > 2400 || w < 80) continue;
        try {
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, 0, 0, w, h);
          var data = ctx.getImageData(0, 0, w, h);
          var code = window.jsQR
            ? jsQR(data.data, w, h, { inversionAttempts: "attemptBoth" })
            : null;
          if (code && code.data) {
            deliver(code.data, statusEl);
            return;
          }
        } catch (e) {
        }
      }
      statusEl.textContent = window.jsQR
        ? T("scandlg.no_code", "未识别到二维码")
        : T("scandlg.lib_missing", "解码库未加载");
      statusEl.style.color = "#ff5b6e";
    };
    img.onerror = function () {
      statusEl.textContent = T("scandlg.img_fail", "图片读取失败");
      statusEl.style.color = "#ff5b6e";
    };
    img.src = URL.createObjectURL(file);
  }

  function open() {
    if (overlay) return;

    overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;z-index:9999;background:#04101e;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:18px";

    var title = document.createElement("div");
    title.textContent = T("scandlg.title", "扫描电路二维码");
    title.style.cssText = "color:#00d4ff;font-size:15px;letter-spacing:1px";

    var hint = document.createElement("div");
    hint.textContent = T("scandlg.hint", "请选择一处清晰的电路二维码图片进行识别");
    hint.style.cssText = "color:#7dd3fc;font-size:12px;text-align:center;max-width:520px;line-height:1.6";

    var tip = document.createElement("div");
    tip.textContent = T("scandlg.tip", "跨设备传输电路，建议直接使用 .sav 文件，更稳定");
    tip.style.cssText = "color:#ffce4a;font-size:12px;text-align:center;max-width:520px;line-height:1.6";

    var statusEl = document.createElement("div");
    statusEl.style.cssText = "color:#7dd3fc;font-size:12px;text-align:center;min-height:18px";
    statusEl.textContent = T("scandlg.waiting", "等待选择图片…");

    var row = document.createElement("div");
    row.style.cssText = "display:flex;gap:10px";

    var pick = document.createElement("button");
    pick.type = "button";
    pick.textContent = T("scandlg.pick", "选择图片");
    pick.style.cssText = "height:36px;padding:0 18px;border-radius:7px;border:1px solid #00d4ff;background:#0b3350;color:#00d4ff;font-size:13px;font-weight:600";

    var quit = document.createElement("button");
    quit.type = "button";
    quit.textContent = T("scandlg.close", "关闭");
    quit.style.cssText = "height:36px;padding:0 16px;border-radius:7px;border:1px solid #1b4a7a;background:#0d2845;color:#cfeaff;font-size:13px";

    var input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.style.display = "none";

    row.appendChild(pick);
    row.appendChild(quit);
    overlay.appendChild(title);
    overlay.appendChild(hint);
    overlay.appendChild(tip);
    overlay.appendChild(statusEl);
    overlay.appendChild(row);
    overlay.appendChild(input);
    document.body.appendChild(overlay);

    pick.addEventListener("click", function () { input.click(); });
    quit.addEventListener("click", close);
    input.addEventListener("change", function () {
      var f = input.files && input.files[0];
      if (f) decodeImage(f, statusEl);
    });
  }

  document.addEventListener("langchange", function () {
    if (overlay) { close(); open(); }
  });

  window.CircuitScan = { open: open, close: close };
})();