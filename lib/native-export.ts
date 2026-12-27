"use client";

import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { dayKey } from "./time";

export type ExportResult = "downloaded" | "shared" | "cancelled";

/**
 * Export as a JSON download on the web, or via the Android system share sheet
 * (Filesystem + Share) from the APK. The file never contains the API key.
 */
export async function exportBackupFile(
  backup: unknown,
  now: number = Date.now(),
): Promise<ExportResult> {
  const filename = `codetok-backup-${dayKey(now)}.json`;
  const json = JSON.stringify(backup, null, 2);

  if (Capacitor.isNativePlatform()) {
    const file = await Filesystem.writeFile({
      path: filename,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    try {
      await Share.share({
        title: "CodeTok 数据备份",
        text: "CodeTok 本地数据备份（不包含 API Key 或设置）",
        files: [file.uri],
        dialogTitle: "保存或分享备份文件",
      });
      return "shared";
    } catch (error) {
      if (error instanceof Error && /cancel/i.test(error.message)) {
        return "cancelled";
      }
      throw error;
    }
  }

  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "downloaded";
}
