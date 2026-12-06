const appContent = document.getElementById("app-content");
const fileWarning = document.getElementById("file-protocol-warning");

if (window.location.protocol === "file:") {
  appContent.hidden = true;
  fileWarning.hidden = false;
} else {
  const appScript = document.createElement("script");
  appScript.type = "module";
  appScript.src = "./src/main.mjs";
  document.head.appendChild(appScript);
}
