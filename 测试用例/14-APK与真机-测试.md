# 14 APK 与真机测试

## 环境

- APK 路径：`android/app/build/outputs/apk/release/app-release.apk`
- adb：`/opt/homebrew/bin/adb`
- 包名：`com.randerous.jianyin`

## 用例

| ID | 测试点 | 方法 | 通过标准 |
|---|---|---|---|
| APK-01 | APK 构建 | `npm run android:apk` | BUILD SUCCESSFUL |
| APK-02 | ABI 检查 | `unzip -l app-release.apk | grep '^lib/'` | 只有 `lib/arm64-v8a/...` |
| APK-03 | 版本检查 | `aapt dump badging` | `versionName=1.0.48`，`versionCode=49` |
| APK-04 | 覆盖安装 | `adb install -r app-release.apk` | Success，数据未清空 |
| APK-05 | 签名检查 | `apksigner verify --print-certs app-release.apk` | SHA-256 为 `09392c015136c81b1aa60be09958ba2d8218dccba822d275124f2d5dba226d92` |
| APK-06 | 启动检查 | `adb shell am start -n com.randerous.jianyin/.MainActivity` | App 打开，无崩溃 |
| APK-07 | 本地播放 | 下载管理点恢复歌曲 | `audio.currentSrc` 为 `blob:` |
| APK-08 | 底部固定层 | 真机播放后切“我的” | 无 1/4 留白，root 为 `has-mini-player`，迷你播放器叠在底部 tab bar 之上 |
| APK-09 | 真机 EQ 效果 | 播放歌曲，设置选「均衡·原声 Hi-Fi」听感对比原声 | 声音更饱满/清晰，无爆音、无卡顿；切「原声」恢复直出 |
| APK-10 | 真机 EQ 持久化 | 选 vocal + 强度 50，杀进程重开 | 设置保持，播放时 EQ 仍生效 |
| APK-11 | 真机 EQ 切歌 | EQ 开启时连续切歌/前后台切换 | 播放不中断、无静音，EQ 持续生效 |

## v1.0.48 无真机时的静态校验记录（2026-11-30）

本机无 Android 设备，APK-04/06/07/08 暂时无法执行；已对 release 产物做静态核对：

- 下载直链：`gh release download v1.0.48 -p app-release.apk`（`curl` 在此网络下多次断流，`gh` 可完整取回）。
- `app-release.apk` 96,280,331 B，sha256 `63bcf059f5510f0259faf7bd610d798e8ec814f8a834b3ecb5947df912be7dd6`（GitHub 资产 digest 一致）。
- 签名：APK Signing Block 含 `0x7109871a`（v2）、`0x504b4453`、`0x42726577`；v2 证书 SHA-256 `09392c015136c81b1aa60be09958ba2d8218dccba822d275124f2d5dba226d92`，与 APK-05 相同，可覆盖安装。
- Manifest（手写 AXML 解析，`keytool`/`aapt` 未安装）：`versionCode 49`、`versionName 1.0.48`、`package com.randerous.jianyin`、`minSdkVersion 24`、`targetSdkVersion 35`、`compileSdkVersion 36`。
- `lib/` 仅 `arm64-v8a`（APK-02 通过）。
- 包内 `assets/www/nodejs-project/server.mjs` 与仓库 `server.mjs` sha256 均为 `bd04b5b8012b7cd07b1fd0eed68c11ac7d26305592fc16d6edde59f6e6b598fb`。
- 包内前端产物 `dist/assets/index-HvKt1uhG.js`、`index-BkRrtlAF.css` 与本地 `dist/` sha256 一致，且包含 `mobile-tab-bar`、`Bilibili 收藏夹`、`/api/image?url=`。

## 通过标准

- 禁止 `adb uninstall`。
- 覆盖安装后 `firstInstallTime` 不应改变。
