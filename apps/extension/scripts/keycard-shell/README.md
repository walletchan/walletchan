# Test Keycard Shell locally

This is a headless test of [Shell firmware b7c6f25a](https://github.com/keycard-tech/keycard-shell/tree/b7c6f25a932cc7b8826b92ed12d4f03e12ffc8a9). Use a disposable Linux copy of this source with its host-test dependencies, GCC, GNU sed and CMake 3.20 or later. The build modifies the test CMake file and exposes the upstream export function in a test-only copy. It disables sanitizers and uses generic intrinsics and signed characters on ARM Linux to match the x86 host tests. No device firmware is flashed.

From the extension directory, after building the Chromium extension and installing Playwright Chromium, run the following. Use only a new, empty Anvil instance. Omit the RPC setting to skip the mined transaction.

```sh
# Start in another terminal
anvil --host 127.0.0.1 --port 18743 --chain-id 31337

# Set firmware to the absolute path of the disposable source tree
sh scripts/keycard-shell/build.sh "$firmware" &&
SHELL_TEST_DRIVER="$firmware/tests/native/test_walletchan" \
SHELL_TEST_RPC=http://127.0.0.1:18743 pnpm exec tsx scripts/keycard-shell-qa.ts
```

On macOS run the build inside Linux and point `SHELL_TEST_DRIVER` at an executable wrapper that forwards binary stdin to the Linux binary and returns its stdout and exit status. No networking is needed by the driver. For example, with a matching Linux image and the binary copied next to the wrapper, use the following.

```sh
#!/bin/sh
exec docker run --rm -i --network none -v "$(dirname "$0")/test_walletchan:/driver:ro" python:3.12-bookworm /driver
```

- `driver.c` reuses the upstream host card, UI and Ethereum test helpers. It exercises the real QR detector, UR assembly, request parser, digest computation, path selection and response encoder. If the detector misses a frame, it tries the same captured pixels once at a closer simulated distance and logs the retry. An unreadable frame fails the test. Every invocation starts fresh. The harness asserts the exact command sent to the simulated card. Refusal must produce no signing command and no signature QR.
- `emulator.ts` uses fixed synthetic test keys and the upstream test chain code. It exercises both paths, all four legacy signature widths, EIP-1559, personal messages, SIWE, refusal and reordered EIP-712 frames including a Safe transaction.
- `browser.ts` uses a disposable Chromium profile and loopback dapp. It sends a firmware export through a simulated camera, captures pixels from the extension’s signing tab, checks the reviewed digest, and presents the firmware reply through the same scanner. It checks stale responses and adding another account. With Anvil it also verifies the mined sender and nonce.

Only use synthetic inputs. The test harness is outside the extension bundle. A real Shell, card, camera and user review are still needed to check optics, timing, device prompts and release-firmware compatibility.
