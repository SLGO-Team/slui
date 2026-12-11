# Changelog

## [0.14.0](https://github.com/SLGO-Team/slui/compare/v0.13.1...v0.14.0) (2026-12-11)


### Features

* **overlay:** game aspect setting keeps the overlay off letterbox bars ([#145](https://github.com/SLGO-Team/slui/issues/145)) ([64dc88a](https://github.com/SLGO-Team/slui/commit/64dc88a16d5dc778eeadda94e5d577368907ef2a))
* **protocol:** replay camera state and commands ([#135](https://github.com/SLGO-Team/slui/issues/135)) ([36997e8](https://github.com/SLGO-Team/slui/commit/36997e809c0c29ba46f860070fbb22951c3efed3))
* **replay:** camera panel, timeline key marks and minimap camera path ([#137](https://github.com/SLGO-Team/slui/issues/137)) ([a780585](https://github.com/SLGO-Team/slui/commit/a780585c9e619dd4fe2a5c6f879a22fb285056cf))
* **replay:** camera script in the replay camera panel ([#140](https://github.com/SLGO-Team/slui/issues/140)) ([9a04aea](https://github.com/SLGO-Team/slui/commit/9a04aeaba55621eaa72987fd7ecd0b1e1ab8fdc7))
* **replay:** click the replay UI directly while the game shows its cursor ([#141](https://github.com/SLGO-Team/slui/issues/141)) ([04006ad](https://github.com/SLGO-Team/slui/commit/04006ad6d52466de5ede7c31bc7045398d0164a1))
* **replay:** fine seek with frame steps, zoomed timeline and typed time ([#139](https://github.com/SLGO-Team/slui/issues/139)) ([7568c83](https://github.com/SLGO-Team/slui/commit/7568c83cd5f1a3845365e979cb8a66f54ba32dc7))
* **replay:** replay HUD settings, substitute crosshair and hit marker ([#144](https://github.com/SLGO-Team/slui/issues/144)) ([5b69b47](https://github.com/SLGO-Team/slui/commit/5b69b476d1badfc5e5ab8e81cc504e955498bd3a))
* **replay:** separate the demo bar's display and control keys ([#138](https://github.com/SLGO-Team/slui/issues/138)) ([fc0244a](https://github.com/SLGO-Team/slui/commit/fc0244ae4e24f18666adff7d26c3a2a78db6ff84))


### Bug Fixes

* **killfeed:** time replay notices on the HUD clock ([#143](https://github.com/SLGO-Team/slui/issues/143)) ([5806db3](https://github.com/SLGO-Team/slui/commit/5806db3643070f59a06c52c80e864d8474069986))
* **replay:** 修复运镜类型、预设和环绕参数交互 ([#142](https://github.com/SLGO-Team/slui/issues/142)) ([044b195](https://github.com/SLGO-Team/slui/commit/044b195ecbb8f593660bd25337576789e8a0e4cb))

## [0.13.1](https://github.com/SLGO-Team/slui/compare/v0.13.0...v0.13.1) (2026-11-25)


### Bug Fixes

* **chat:** keep a held chat key from typing through a Chinese IME ([#127](https://github.com/SLGO-Team/slui/issues/127)) ([aeeff96](https://github.com/SLGO-Team/slui/commit/aeeff9600a4a06557941c8b61892ed8780496531))
* **installer:** keep the wizard's guards on silent installs; tighten mock and license checks ([#130](https://github.com/SLGO-Team/slui/issues/130)) ([b1874f9](https://github.com/SLGO-Team/slui/commit/b1874f9a7d4ae68634ab0c075c5558f884f8af5d))
* **overlay:** sync settings before rename, retry registry reads, free sockets on page reload ([#126](https://github.com/SLGO-Team/slui/issues/126)) ([7e7ede0](https://github.com/SLGO-Team/slui/commit/7e7ede0f8ef0dc845b2616808d9d4d84d5479032))
* **replay:** retry a highlights jump the command budget held back ([#128](https://github.com/SLGO-Team/slui/issues/128)) ([7a449ee](https://github.com/SLGO-Team/slui/commit/7a449ee05c6932ced7b9a957a7f58dd4c4d323e6))


### Performance Improvements

* **overlay:** cut per-frame minimap and HUD re-render work ([#122](https://github.com/SLGO-Team/slui/issues/122)) ([96b09e8](https://github.com/SLGO-Team/slui/commit/96b09e81d6450ba7ba3c13d420eddc033cc27eea))
* **overlay:** drop per-frame plan clone and relay frame copies in Rust ([#125](https://github.com/SLGO-Team/slui/issues/125)) ([09312db](https://github.com/SLGO-Team/slui/commit/09312dbc882334fe8aeff094463bea4f404b94e2))

## [0.13.0](https://github.com/SLGO-Team/slui/compare/v0.12.0...v0.13.0) (2026-11-18)


### Features

* **conditions:** warn when SL's display mode minimizes the game whenever it loses focus ([#109](https://github.com/SLGO-Team/slui/issues/109)) ([346137d](https://github.com/SLGO-Team/slui/commit/346137dffa684d1d1bb0d4e0cca5098b8b0ddebf))
* **hud:** follow CS2 teammate colour rule by game mode and player limit ([#118](https://github.com/SLGO-Team/slui/issues/118)) ([90f12e8](https://github.com/SLGO-Team/slui/commit/90f12e8660fe0264a16f4b9ae634afdeda9d813e))
* **killfeed:** draw the blind and ability-assist icons ([#105](https://github.com/SLGO-Team/slui/issues/105)) ([171a6a9](https://github.com/SLGO-Team/slui/commit/171a6a9c2e20288bf0c91c6a1da1aae4bbfc69e0))
* **minimap:** align radar icon scale, dynamic zoom, keycard and frame with CS2 ([#116](https://github.com/SLGO-Team/slui/issues/116)) ([54d14f0](https://github.com/SLGO-Team/slui/commit/54d14f0de2c356e28821f93f0dec3eb7528b1318))
* **minimap:** CS2 spectate selection box and observer player numbers ([#117](https://github.com/SLGO-Team/slui/issues/117)) ([dacb89e](https://github.com/SLGO-Team/slui/commit/dacb89e67ebd24a66bccd72f9cf0794648280365))
* **minimap:** show CS2 speaking icons for teammates on the radar ([#119](https://github.com/SLGO-Team/slui/issues/119)) ([8d702fb](https://github.com/SLGO-Team/slui/commit/8d702fb734f85276edf74561071c0a8c8e83e5d8))
* **protocol:** demo replay clock, warmup timeline, replay HUD and minimap v7 free camera ([#111](https://github.com/SLGO-Team/slui/issues/111)) ([7bcc04c](https://github.com/SLGO-Team/slui/commit/7bcc04c89269f35a9d79e002199212506b463e3d))
* **protocol:** demo replay events, commands and omniscient match snapshot ([#110](https://github.com/SLGO-Team/slui/issues/110)) ([d24e92b](https://github.com/SLGO-Team/slui/commit/d24e92b9b25c5001b10e2c94a78dff0d9ce9ece7))
* **protocol:** minimap v7 shows a replay viewer's own recorded player ([#112](https://github.com/SLGO-Team/slui/issues/112)) ([f5452e5](https://github.com/SLGO-Team/slui/commit/f5452e5190b0c29b310d484756b618ec623b2bae))
* **protocol:** Round Swing in career stats and match summaries ([#107](https://github.com/SLGO-Team/slui/issues/107)) ([0794238](https://github.com/SLGO-Team/slui/commit/07942384df2ecdc6bc16657187661715af8d9005))
* **replay:** demo replay controller, catalog and omniscient HUD ([#113](https://github.com/SLGO-Team/slui/issues/113)) ([8f77e1c](https://github.com/SLGO-Team/slui/commit/8f77e1c5fcbf8621047b5ea2c7e19a61292a93d1))


### Bug Fixes

* **blur:** stop SLUI crashing when the game window restores from minimized ([#108](https://github.com/SLGO-Team/slui/issues/108)) ([45417eb](https://github.com/SLGO-Team/slui/commit/45417ebc0cdc4400ab88aa90626afa4b89eb9aa6))
* **overlay:** drop web-native input, inert speed ticks, replay names in SLGO colours ([#121](https://github.com/SLGO-Team/slui/issues/121)) ([8508f6d](https://github.com/SLGO-Team/slui/commit/8508f6dd3ce2265b585ff0f27137953d9768c57d))
* **replay:** CS2 highlights, instant playback feedback and a command budget on the demo bar ([#115](https://github.com/SLGO-Team/slui/issues/115)) ([b3fcc44](https://github.com/SLGO-Team/slui/commit/b3fcc446c5c1142bad0e0af84644125bf7b2c2b4))
* **replay:** F6 as the replay console key and WebView2 hosts in foreground diagnostics ([#114](https://github.com/SLGO-Team/slui/issues/114)) ([cd8fe7f](https://github.com/SLGO-Team/slui/commit/cd8fe7f0110fe7959405b5ae10a54d670642379e))

## [0.12.0](https://github.com/SLGO-Team/slui/compare/v0.11.0...v0.12.0) (2026-11-05)


### Features

* **home:** open the log folder and the project page from the About settings ([#85](https://github.com/SLGO-Team/slui/issues/85)) ([7be218b](https://github.com/SLGO-Team/slui/commit/7be218b4e6cc4f9d119ac957097f1e689842610f))
* **hotkeys:** make the global and team chat keys configurable ([#86](https://github.com/SLGO-Team/slui/issues/86)) ([bdc0cf1](https://github.com/SLGO-Team/slui/commit/bdc0cf152bddf78d9065e8add39d11e558d27930))
* **killfeed:** draw CS2's flash-assist icon ([#84](https://github.com/SLGO-Team/slui/issues/84)) ([bb2ba6d](https://github.com/SLGO-Team/slui/commit/bb2ba6d8254c10920ef0fa46ebfacdf98cb1eae1))
* **protocol:** career API contract (profile, recent matches, match detail) ([#98](https://github.com/SLGO-Team/slui/issues/98)) ([cd97e9b](https://github.com/SLGO-Team/slui/commit/cd97e9be8e9c63c07b2b9c266c11aeca17307f80))


### Bug Fixes

* **chat:** keep each pending send's result when a second message is sent ([#91](https://github.com/SLGO-Team/slui/issues/91)) ([514c245](https://github.com/SLGO-Team/slui/commit/514c245e6781d02202e3f026484fdfba197c6eee))
* **connection:** detect dead sidecar connections and bound socket queues ([#99](https://github.com/SLGO-Team/slui/issues/99)) ([1e2d7f9](https://github.com/SLGO-Team/slui/commit/1e2d7f9b7b44238e57fdb4b10b646480be73f2c1))
* **hotkeys:** keep R for the open shop's teammate request ([#87](https://github.com/SLGO-Team/slui/issues/87)) ([5975aea](https://github.com/SLGO-Team/slui/commit/5975aeae0b1d50e98a0ab03abc06e5ee27f62dbb))
* **installer:** fail instead of dropping build-installer arguments that PowerShell's npm loses ([#104](https://github.com/SLGO-Team/slui/issues/104)) ([77f85d9](https://github.com/SLGO-Team/slui/commit/77f85d9d9eb12b610956c4e07e9da0c5b772cee8))
* **installer:** finish uninstalls with leftovers, add silent setup and correct the installed size ([#100](https://github.com/SLGO-Team/slui/issues/100)) ([1959ca3](https://github.com/SLGO-Team/slui/commit/1959ca32970c59bc8a50ffd865399f44810e9417))
* **installer:** publish as SLGO Team, ship third-party licenses and keep silent installs in place ([#103](https://github.com/SLGO-Team/slui/issues/103)) ([31136ea](https://github.com/SLGO-Team/slui/commit/31136ea7dcca82a07e37a1f458162dfbeec3564d))
* **installer:** reinstall in place and remove only the invoking user's data ([#94](https://github.com/SLGO-Team/slui/issues/94)) ([80c785b](https://github.com/SLGO-Team/slui/commit/80c785be463f5496d5d1633e4abe4b2861d34b24))
* **minimap:** blend the radar map with the background like CS2's additive map ([#83](https://github.com/SLGO-Team/slui/issues/83)) ([ab76797](https://github.com/SLGO-Team/slui/commit/ab76797f686ed46ce8eda7329f6f1e92f4715f7a))
* **security:** add a webview CSP and validate server-sent sidecar and image URLs ([#95](https://github.com/SLGO-Team/slui/issues/95)) ([f99bb43](https://github.com/SLGO-Team/slui/commit/f99bb436da2cad8a64ebad11f27e5d31f0a5100b))
* **security:** give the overlay and home windows only the commands each one calls ([#96](https://github.com/SLGO-Team/slui/issues/96)) ([7a76b28](https://github.com/SLGO-Team/slui/commit/7a76b282c9a8015c2328722a05141b0eed508791))
* **security:** scope the opener permission and bound sidecar frames, overlay log lines and the settings file ([#92](https://github.com/SLGO-Team/slui/issues/92)) ([ef77ef9](https://github.com/SLGO-Team/slui/commit/ef77ef97519aa4d0c3b449bee6ea4041c290b8bf))
* **session:** keep the retry when a late connect result follows a failure, and back off on bare 429s ([#89](https://github.com/SLGO-Team/slui/issues/89)) ([bb97c17](https://github.com/SLGO-Team/slui/commit/bb97c179240b3aae2ceb5a720f8d9cbf77480700))
* **shop:** never leave a card blocked or an old column, hover or failure behind ([#88](https://github.com/SLGO-Team/slui/issues/88)) ([370953d](https://github.com/SLGO-Team/slui/commit/370953df34d2d9977591ae3a0b7af8341a43d080))
* **shop:** refuse every shop command on stale data and match hotkeys by virtual key ([#101](https://github.com/SLGO-Team/slui/issues/101)) ([fe7a977](https://github.com/SLGO-Team/slui/commit/fe7a977ca7e3ee67f9c5632a164e777d83fa503e))
* **updater:** check the build's own control plane, cap downloads and keep a verified installer ([#97](https://github.com/SLGO-Team/slui/issues/97)) ([eee834a](https://github.com/SLGO-Team/slui/commit/eee834a26792ac6fd34686cc609907570ee159ad))
* **updater:** read the signed trusted comment and keep Installing over late check results ([#90](https://github.com/SLGO-Team/slui/issues/90)) ([e7eb565](https://github.com/SLGO-Team/slui/commit/e7eb565e383327bfdc0981d4686ea24e9a65e4e8))


### Performance Improvements

* **overlay:** idle while hidden, cheaper radar and world-blur loops, WebP shop images ([#81](https://github.com/SLGO-Team/slui/issues/81)) ([e3cdd2b](https://github.com/SLGO-Team/slui/commit/e3cdd2bdf2a7840c9c1ef34735f57e0d41621ba2))

## [0.11.0](https://github.com/SLGO-Team/slui/compare/v0.10.2...v0.11.0) (2026-10-30)


### Features

* **home:** tell the player when the installed theme pack is incomplete ([#77](https://github.com/SLGO-Team/slui/issues/77)) ([dda9c7d](https://github.com/SLGO-Team/slui/commit/dda9c7d43013d42fab8b50f4781458ca87d83b2f))
* **sidecar:** prove the game's PC through the game log when the address differs ([#79](https://github.com/SLGO-Team/slui/issues/79)) ([9bdd520](https://github.com/SLGO-Team/slui/commit/9bdd520c6e8de4b9082d363a05b7aad0d0ec0d15))


### Bug Fixes

* **overlay:** hand input back to the game when SLUI cannot take it ([#80](https://github.com/SLGO-Team/slui/issues/80)) ([bf54dc5](https://github.com/SLGO-Team/slui/commit/bf54dc5c4d66c9718cc067d5cc752a9d3b4ce319))

## [0.10.2](https://github.com/SLGO-Team/slui/compare/v0.10.1...v0.10.2) (2026-10-30)


### Bug Fixes

* **overlay:** close the shop and chat when the overlay loses the foreground ([#75](https://github.com/SLGO-Team/slui/issues/75)) ([164c6a5](https://github.com/SLGO-Team/slui/commit/164c6a55ead5840666c903a369550283aa3ad400))

## [0.10.1](https://github.com/SLGO-Team/slui/compare/v0.10.0...v0.10.1) (2026-10-29)


### Bug Fixes

* **diagnostics:** log why the shop closes and what the shop key saw ([#73](https://github.com/SLGO-Team/slui/issues/73)) ([33c88b2](https://github.com/SLGO-Team/slui/commit/33c88b26ca4490028a499949454b15186dc8ec7b))

## [0.10.0](https://github.com/SLGO-Team/slui/compare/v0.9.0...v0.10.0) (2026-10-28)


### Features

* **diagnostics:** write a session log players can attach to reports ([#72](https://github.com/SLGO-Team/slui/issues/72)) ([4560b0b](https://github.com/SLGO-Team/slui/commit/4560b0b6916a4d0e687a6d4a29268adeeb03629f))
* **home:** show the Steam avatar and persona name on the status tile ([#70](https://github.com/SLGO-Team/slui/issues/70)) ([c90f677](https://github.com/SLGO-Team/slui/commit/c90f677a3494ed386e429900094d7ffb09d85629))
* **shop:** play only the three sounds CS2's buy menu uses ([#67](https://github.com/SLGO-Team/slui/issues/67)) ([9da67c8](https://github.com/SLGO-Team/slui/commit/9da67c8be23f67da56ccd870676c00f5d09b4d04))
* **shop:** purchase refunds from the plugin (CS2 sellback) ([#66](https://github.com/SLGO-Team/slui/issues/66)) ([a873600](https://github.com/SLGO-Team/slui/commit/a873600460ca38ca7c135bd067fe2ea1a065cb0d))
* **teamselect:** CS2 team select menu from the plugin's team session ([#64](https://github.com/SLGO-Team/slui/issues/64)) ([f9d3382](https://github.com/SLGO-Team/slui/commit/f9d3382053b248c76ad5db024d13984adb79ef14))


### Bug Fixes

* **home:** block the web context menu outside text fields and selections ([#69](https://github.com/SLGO-Team/slui/issues/69)) ([28a4a22](https://github.com/SLGO-Team/slui/commit/28a4a224b08a2388745dae06fee315b245606aaa))
* **overlay:** keep the arrow cursor on unbuyable items and block the web context menu ([#68](https://github.com/SLGO-Team/slui/issues/68)) ([bf54ff0](https://github.com/SLGO-Team/slui/commit/bf54ff035809a2f7b32d5118c30c83c1e2bcb8c4))
* **session:** end the game session on quit and show the overlay only while connected ([#71](https://github.com/SLGO-Team/slui/issues/71)) ([9b6724a](https://github.com/SLGO-Team/slui/commit/9b6724aa1dc0b5e314d4a6530f52bed65af88d2f))

## [0.9.0](https://github.com/SLGO-Team/slui/compare/v0.8.0...v0.9.0) (2026-10-24)


### Features

* **shop:** SCP teammate purchase requests in the CS2 dropped-weapons area ([#50](https://github.com/SLGO-Team/slui/issues/50)) ([e5d6dfe](https://github.com/SLGO-Team/slui/commit/e5d6dfeeabc186e85c710e7c60bd7664904e0292))


### Bug Fixes

* **deps:** update Tauri 2.12, React 19.3 and vite 7.3.7 ([#59](https://github.com/SLGO-Team/slui/issues/59)) ([6a4e95c](https://github.com/SLGO-Team/slui/commit/6a4e95c6c7d294fd6a0d1d39e40414aeab784347))
* **sync:** restart sequence tracking at each connection's baseline ([#63](https://github.com/SLGO-Team/slui/issues/63)) ([ca76770](https://github.com/SLGO-Team/slui/commit/ca76770a45d298af4d11550e32e3c02051147c5c))


### Performance Improvements

* **build:** build slui_lib as the rlib slui.exe links only ([#57](https://github.com/SLGO-Team/slui/issues/57)) ([ab65b63](https://github.com/SLGO-Team/slui/commit/ab65b63168d00dece113f07b42d995797997d293))
* **build:** size-optimised release profile ([#56](https://github.com/SLGO-Team/slui/issues/56)) ([a69addd](https://github.com/SLGO-Team/slui/commit/a69adddb8e11ac084f0a43c58cc011e5a4a25a90))
* **fonts:** ship the bundled fonts as lossless WOFF2 ([#54](https://github.com/SLGO-Team/slui/issues/54)) ([cb5e351](https://github.com/SLGO-Team/slui/commit/cb5e351ec0e89b0cd68c1120ce46ad7b60c35170))
* **overlay:** packages carry no mock code, debug panels or preview art ([#55](https://github.com/SLGO-Team/slui/issues/55)) ([0e118b0](https://github.com/SLGO-Team/slui/commit/0e118b0b379f0f48af1c81af7fcdec23c81812e1))
* **overlay:** panels select their own time from a shared clock ([#53](https://github.com/SLGO-Team/slui/issues/53)) ([f54d601](https://github.com/SLGO-Team/slui/commit/f54d601f1f33658c8366c60f9bc8ce038e9a5d3b))
* **overlay:** query the foreground window's process only when the window changes ([#58](https://github.com/SLGO-Team/slui/issues/58)) ([ed1b88b](https://github.com/SLGO-Team/slui/commit/ed1b88b630cfa77c4c359109f7f60ed85df8685d))

## [0.8.0](https://github.com/SLGO-Team/slui/compare/v0.7.0...v0.8.0) (2026-10-21)


### Features

* **hud:** CS2 spectator panel while watching a player ([#48](https://github.com/SLGO-Team/slui/issues/48)) ([4015033](https://github.com/SLGO-Team/slui/commit/4015033b2d9f7d2b49dd91e6a3a4ebae3406d06c))
* **overlay:** 16:10 and 4:3 layouts follow Panorama's height scaling ([#37](https://github.com/SLGO-Team/slui/issues/37)) ([7901ae5](https://github.com/SLGO-Team/slui/commit/7901ae526a3be042b4b730d7d629ba8c92201b73))
* **overlay:** own world blur under the scoreboard and shop mask ([#46](https://github.com/SLGO-Team/slui/issues/46)) ([ce67cdc](https://github.com/SLGO-Team/slui/commit/ce67cdc0164445cb307d93d424e5ecdbaeb9b3bd))
* **overlay:** world blur under the remaining HUD panels ([#47](https://github.com/SLGO-Team/slui/issues/47)) ([3841269](https://github.com/SLGO-Team/slui/commit/3841269d8a95a37d0d1efb1b8110891af32d79d1))
* **protocol:** scoreboard.snapshot event and scoreboard client feature ([#42](https://github.com/SLGO-Team/slui/issues/42)) ([cbe895f](https://github.com/SLGO-Team/slui/commit/cbe895f0fad533ed81baab8612007a2617bae64f))
* **scoreboard:** CS2 scoreboard on a held key with cursor mode, sorting and stat pages ([#44](https://github.com/SLGO-Team/slui/issues/44)) ([e24cc02](https://github.com/SLGO-Team/slui/commit/e24cc022e8868daa8de75cdabb7d3de8d96238a6))
* **updater:** one-click auto-update ([#43](https://github.com/SLGO-Team/slui/issues/43)) ([603e41a](https://github.com/SLGO-Team/slui/commit/603e41a4bfd3412f8c1dc853c91e65348f071d34))


### Bug Fixes

* **minimap:** team-coloured radar frame, no overview caption, hidden offline ([#39](https://github.com/SLGO-Team/slui/issues/39)) ([0560fd7](https://github.com/SLGO-Team/slui/commit/0560fd7607a6d9b5a7e6e7f9ebf343945e32bb40))
* **shop,hudmessages:** team-colour balance, navbar and hint bars; drop pause/pending labels ([#40](https://github.com/SLGO-Team/slui/issues/40)) ([54ea412](https://github.com/SLGO-Team/slui/commit/54ea412f469503390c31fa8ba84c933ed4321338))
* **shop:** buy-menu mask covers the HUD panels, as in CS2's hud.xml ([#41](https://github.com/SLGO-Team/slui/issues/41)) ([beceeb5](https://github.com/SLGO-Team/slui/commit/beceeb5e6b2c015f5762aaf4a502586fd086b1eb))
* **updater:** manage the updater state before the windows are built ([#45](https://github.com/SLGO-Team/slui/issues/45)) ([3f92954](https://github.com/SLGO-Team/slui/commit/3f92954b057942a33d49f3150380a334c91a0ff3))

## [0.7.0](https://github.com/SLGO-Team/slui/compare/v0.6.0...v0.7.0) (2026-10-18)


### Features

* **killfeed:** CS2 top-right killfeed from hud.killfeed ([#35](https://github.com/SLGO-Team/slui/issues/35)) ([14d1e1c](https://github.com/SLGO-Team/slui/commit/14d1e1c73a197befe89b940a96a112b308696f16))
* **minimap:** v6 renders the plugin's actual room layout ([#33](https://github.com/SLGO-Team/slui/issues/33)) ([c1cd15f](https://github.com/SLGO-Team/slui/commit/c1cd15fb727a03a33a544e3c83255643550a76cf))

## [0.6.0](https://github.com/SLGO-Team/slui/compare/v0.5.0...v0.6.0) (2026-10-14)


### Features

* **session:** show why a server instance ended ([#32](https://github.com/SLGO-Team/slui/issues/32)) ([80bb335](https://github.com/SLGO-Team/slui/commit/80bb33534575075cdb405cab9215da6f405b7a62))
* **sidecar:** 经 Rust 层不发 SNI 连接 sidecar ([#30](https://github.com/SLGO-Team/slui/issues/30)) ([e9ed66a](https://github.com/SLGO-Team/slui/commit/e9ed66a9827f5fcab1c8763d04eb14a8833a4ba4))


### Bug Fixes

* **session:** show an ended server instance as restarting ([#31](https://github.com/SLGO-Team/slui/issues/31)) ([c086c40](https://github.com/SLGO-Team/slui/commit/c086c40d5a6b31de21299e8ec467a8ce9667a465))


### Performance Improvements

* **ci:** slimmer debug info for the CI Rust cache ([#27](https://github.com/SLGO-Team/slui/issues/27)) ([ddf24d8](https://github.com/SLGO-Team/slui/commit/ddf24d89fcc47e4877f75e7134b88f92b4bb35cf))
* **installer:** build slui-setup once for the installer and the uninstaller ([#29](https://github.com/SLGO-Team/slui/issues/29)) ([516c1f2](https://github.com/SLGO-Team/slui/commit/516c1f25e8c78a9ea96fe9b4826f0c411680c985))

## [0.5.0](https://github.com/SLGO-Team/slui/compare/v0.4.0...v0.5.0) (2026-10-10)


### Features

* **bottomhud:** CS2-style bottom HUD with balance, ammo and kill cards ([#21](https://github.com/SLGO-Team/slui/issues/21)) ([aa54162](https://github.com/SLGO-Team/slui/commit/aa54162d0fdbe0f37f89a76fdb63a2995de7ddda))


### Bug Fixes

* **bottomhud:** clip each odometer symbol to its row ([#23](https://github.com/SLGO-Team/slui/issues/23)) ([3c17b4b](https://github.com/SLGO-Team/slui/commit/3c17b4ba3d360d4688806db650a1e3019abd76c6))
* **session:** clear the overlay when the server instance ends ([#26](https://github.com/SLGO-Team/slui/issues/26)) ([8cf9e39](https://github.com/SLGO-Team/slui/commit/8cf9e39746f5fe0f6dcd508919800fe04aeb7c3a))
* **shop:** teammate holder pips and CS2 failure banner ([#25](https://github.com/SLGO-Team/slui/issues/25)) ([3b0f6b9](https://github.com/SLGO-Team/slui/commit/3b0f6b98ac8dd712675f72297deaae1f8328e674))

## [0.4.0](https://github.com/SLGO-Team/slui/compare/v0.3.0...v0.4.0) (2026-10-06)


### Features

* **hudmessages:** render CS2 bottom-centre alerts and hints ([#16](https://github.com/SLGO-Team/slui/issues/16)) ([3cba3ab](https://github.com/SLGO-Team/slui/commit/3cba3ab31e83431a2984109ab1a6a3ece8fed21b))
* **hudmessages:** render the CS2 generator progress card and take over the message zone ([#17](https://github.com/SLGO-Team/slui/issues/17)) ([2cd1b57](https://github.com/SLGO-Team/slui/commit/2cd1b57bbd157db0aa406a1190d2d36d8a960ccc))
* **hudmessages:** show the generator overload countdown in the high hint slot ([#20](https://github.com/SLGO-Team/slui/issues/20)) ([87602aa](https://github.com/SLGO-Team/slui/commit/87602aa1efaebe0130138171cf892d32faac0e56))
* **protocol:** add hud.messages and round.result events ([#13](https://github.com/SLGO-Team/slui/issues/13)) ([66edd65](https://github.com/SLGO-Team/slui/commit/66edd657d6e3c3f4b63e838a7f7ff24fa97e4bc2))
* **winpanel:** render the CS2 round result panel with MVP ([#15](https://github.com/SLGO-Team/slui/issues/15)) ([c41fd27](https://github.com/SLGO-Team/slui/commit/c41fd277acf407a3ef058a91ebf45c053d348687))


### Bug Fixes

* **hud:** show CS2's red pause glyph on the timer during a tactical pause ([#18](https://github.com/SLGO-Team/slui/issues/18)) ([9c4bb5f](https://github.com/SLGO-Team/slui/commit/9c4bb5f5d1dacbd472dd824966754bbda4578e47))

## [0.3.0](https://github.com/SLGO-Team/slui/compare/v0.2.2...v0.3.0) (2026-10-05)


### Features

* **installer:** add a branded uninstaller with optional theme pack removal ([#12](https://github.com/SLGO-Team/slui/issues/12)) ([38de6cd](https://github.com/SLGO-Team/slui/commit/38de6cd8c85c5fb53be896a4603ea692dacd56ab))


### Bug Fixes

* **minimap:** play poses out on the plugin's capture timeline ([#11](https://github.com/SLGO-Team/slui/issues/11)) ([6e28557](https://github.com/SLGO-Team/slui/commit/6e285573e9952050237693da3fde32f0f6ebc760))
* **minimap:** rotate the heading-up map smoothly ([#9](https://github.com/SLGO-Team/slui/issues/9)) ([8f497de](https://github.com/SLGO-Team/slui/commit/8f497de7e4bbf6f4fe959473b77da24986f26667))

## [0.2.2](https://github.com/SLGO-Team/slui/compare/v0.2.1...v0.2.2) (2026-10-04)


### Bug Fixes

* **session:** keep the last status during background retries ([#5](https://github.com/SLGO-Team/slui/issues/5)) ([7b64a60](https://github.com/SLGO-Team/slui/commit/7b64a6031c5d95ff2f802c2b8f38789f7ca07ffa))

## [0.2.1](https://github.com/SLGO-Team/slui/compare/v0.2.0...v0.2.1) (2026-10-04)


### Performance Improvements

* **build:** share one Cargo workspace between SLUI and the installer shell ([#3](https://github.com/SLGO-Team/slui/issues/3)) ([83f2f20](https://github.com/SLGO-Team/slui/commit/83f2f203d8f99cd432eb076bdeac78e78b5e7ba9))

## [0.2.0](https://github.com/SLGO-Team/slui/compare/v0.1.0...v0.2.0) (2026-10-04)


### Features

* add CI, release workflow and installer --theme-pack option ([#1](https://github.com/SLGO-Team/slui/issues/1)) ([60d23ff](https://github.com/SLGO-Team/slui/commit/60d23ff9c59f9276472144d1496c2f63646a14d2))
