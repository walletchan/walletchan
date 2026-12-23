#!/bin/sh
# Run on Linux. Pass a disposable copy of the pinned Shell source tree.
set -eu
driver="$(cd "$(dirname "$0")" && pwd)/driver.c"
cd "${1:?Pass the path to a disposable Shell source tree}/tests"
cp "$driver" test_walletchan.c
# Only expose the existing export function to the test binary.
sed 's/^static void core_display_public_eip4527(/void core_display_public_eip4527(/' ../app/core/core.c > ../app/core/walletchan_core.c
sed -i 's@/app/core/core.c$@/app/core/walletchan_core.c@' CMakeLists.txt
if ! grep -q '^shellos_test(walletchan ' CMakeLists.txt; then
  sed -n 's/^shellos_test(core_eth LIBS /shellos_test(walletchan LIBS app_qrcode /p' CMakeLists.txt >> CMakeLists.txt.tmp
  cat CMakeLists.txt.tmp >> CMakeLists.txt
  rm CMakeLists.txt.tmp
fi
cmake -S . -B native "-DCMAKE_C_FLAGS=-U__ARM_ARCH -fsigned-char" -DHOST_TESTS_SANITIZERS=OFF
cmake --build native -j4 --target test_walletchan test_core_eth test_ur test_eip712 test_qrcode
ctest --test-dir native -R '^(core_eth|ur|eip712|qrcode)$' --output-on-failure
