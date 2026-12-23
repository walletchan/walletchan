// Test-only bridge. Link against the upstream host suite, including its scripted
// card and display. Input is synthetic test material only. Never use a real key.
#include <stdio.h>
#define main upstream_tests
#include "test_core_eth.c"
#undef main
#include "qrcode/qrcode.h"
#include "ur/ur_decode.h"
#include "ur/ur.h"

extern void core_display_public_eip4527(uint32_t account, const char* account_type);
extern const char *const EIP4527_STANDARD;
extern const char *const EIP4527_LEDGER_LEGACY;
static uint8_t mode;
static struct quirc detector;
static quirc_pixel_t pixels[QUIRC_WIDTH * QUIRC_HEIGHT];
static ur_t ur;

static void take(void* dst, size_t size) {
  TEST_ASSERT_EQUAL_size_t(size, fread(dst, 1, size, stdin));
}

static void output(ur_type_t expected) {
  uint32_t len;
  ur_type_t type;
  const uint8_t* data = host_ui_ur_qr(&len, &type);
  TEST_ASSERT_NOT_NULL(data);
  TEST_ASSERT_EQUAL_UINT(expected, type);
  TEST_ASSERT_LESS_OR_EQUAL_UINT(200, len);
  char text[1024] = {0};
  ur_out_t out;
  ur_out_init(&out, type, data, len, 200);
  TEST_ASSERT_EQUAL_INT(ERR_OK, ur_encode(&out, text, sizeof(text)));
  printf("OUTPUT %s\n", text);
}

static int scan(struct quirc_data *qr) {
  struct quirc_code code;
  quirc_set_image(&detector, pixels);
  quirc_begin(&detector, NULL, NULL);
  quirc_threshold(&detector);
  quirc_end(&detector);
  if (quirc_count(&detector) != 1) return 0;
  quirc_extract(&detector, 0, &code);
  return quirc_decode(&code, qr) == QUIRC_SUCCESS;
}

static void exercise(void) {
  uint8_t master[32], parent[32], key[32], seal[256], path[40], path_len;
  take(master, 32);
  take(parent, 32);
  take(key, 32);
  take(&path_len, 1);
  TEST_ASSERT_LESS_OR_EQUAL_UINT(40, path_len);
  take(path, path_len);
  expect_export(EXPORT_PUBKEY, NULL, 0, seal);
  card_answers_export(master, false);
  if (mode == 'E' || mode == 'L') {
    expect_export(EXPORT_PUBKEY, path, 8, seal);
    card_answers_export(parent, false);
    expect_export(EXPORT_PUBKEY_CHAIN, path, path_len, seal);
    card_answers_export(key, true);
    host_ui_answer_call("ui_display_ur_qr", CORE_EVT_UI_OK);
    core_display_public_eip4527(0, mode == 'L' ? EIP4527_LEDGER_LEGACY : EIP4527_STANDARD);
    output(CRYPTO_HDKEY);
    return;
  }
  expect_export(EXPORT_PUBKEY_CHAIN, path, path_len, seal);
  card_answers_export(key, true);
  uint8_t expected[72], reply[192], reply_len, frames;
  take(expected, 32);
  memcpy(expected + 32, path, path_len);
  take(&reply_len, 1);
  TEST_ASSERT_LESS_OR_EQUAL_UINT(sizeof(reply), reply_len);
  take(reply, reply_len);
  take(&frames, 1);
  ur.buffer = g_mem_heap;
  ur.data_max_len = sizeof(g_mem_heap);
  app_err_t result = ERR_NEED_MORE_DATA;
  for (unsigned i = 0; i < frames && result == ERR_NEED_MORE_DATA; ++i) {
    struct quirc_data qr;
    static quirc_pixel_t original[QUIRC_WIDTH * QUIRC_HEIGHT];
    take(original, sizeof(original));
    memcpy(pixels, original, sizeof(pixels));
    if (!scan(&qr)) {
      // Simulate moving the same screenshot slightly closer to the lens.
      // quirc thresholds in place, so sample from the original grayscale pixels.
      fprintf(stderr, "Rescanning frame %u of %u at closer range\n", i + 1, frames);
      for (int y = 0; y < QUIRC_HEIGHT; ++y) {
        int sy = QUIRC_HEIGHT / 20 + y * 9 / 10;
        for (int x = 0; x < QUIRC_WIDTH; ++x) {
          int sx = QUIRC_WIDTH / 20 + x * 9 / 10;
          pixels[y * QUIRC_WIDTH + x] = original[sy * QUIRC_WIDTH + sx];
        }
      }
      TEST_ASSERT_TRUE_MESSAGE(scan(&qr), "Shell could not read this QR at either distance");
    }
    result = ur_process_part(&ur, qr.payload, qr.payload_len);
  }
  TEST_ASSERT_EQUAL_INT(ERR_OK, result);
  TEST_ASSERT_EQUAL_UINT(ETH_SIGN_REQUEST, ur.type);
  struct eth_sign_request request = {0};
  TEST_ASSERT_EQUAL_INT(ZCBOR_SUCCESS, cbor_decode_eth_sign_request(ur.data, ur.data_len, &request, NULL));
  int refuse = mode == 'R';
  host_ui_answer_call(confirmation_screen(request.eth_sign_request_data_type.sign_data_type_choice),
                      refuse ? CORE_EVT_UI_CANCELLED : CORE_EVT_UI_OK);
  size_t seal_len = 0;
  if (!refuse) {
    host_ui_answer_call("ui_display_ur_qr", CORE_EVT_UI_OK);
    v2_card_expect_command(&card, INS_SIGN, 1, KEYCARD_SIGN_ECDSA_SECP256K1,
                           expected, 32 + path_len, seal, &seal_len);
    card_answers_sign(reply, reply_len);
  }
  core_eth_eip4527_run(&request);
  if (refuse) {
    sc_card_assert_no_apdu(3);
    TEST_ASSERT_EQUAL_UINT(0, host_ui_call_count("ui_display_ur_qr"));
    TEST_ASSERT_EQUAL_UINT(1, host_ui_call_count(confirmation_screen(request.eth_sign_request_data_type.sign_data_type_choice)));
    puts("OUTPUT refused");
    return;
  }
  // Like upstream, assert the exact digest and path the firmware sent to the card.
  uint8_t block[256];
  TEST_ASSERT_EQUAL_size_t(seal_len + 6, sc_card_apdu(3, block, sizeof(block)));
  TEST_ASSERT_EQUAL_MEMORY(seal, block + 5, seal_len);
  output(ETH_SIGNATURE);
}

int main(void) {
  mode = getchar();
  UNITY_BEGIN();
  RUN_TEST(exercise);
  return UNITY_END();
}
