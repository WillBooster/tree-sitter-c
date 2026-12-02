#ifndef TREE_SITTER_C_UNICODE_NAME_H_
#define TREE_SITTER_C_UNICODE_NAME_H_

#include <stdint.h>
#include <string.h>
#include "unicodeNameData.h"

static uint32_t unicode_range_name(const char *name);

static uint32_t unicode_named_scalar(const char *name) {
    uint32_t low = 0, high = sizeof unicode_name_blocks / sizeof *unicode_name_blocks - 1;
    while (low + 1 < high) {
        uint32_t mid = low + (high - low) / 2;
        const char *first = unicode_name_data + unicode_name_blocks[mid] + 1;
        if (strcmp(name, first) < 0) high = mid;
        else low = mid;
    }
    char candidate[UNICODE_NAME_MAX + 1];
    const char *record = unicode_name_data + unicode_name_blocks[low];
    const char *end = unicode_name_data + unicode_name_blocks[low + 1];
    while (record < end) {
        uint8_t prefix = (uint8_t)*record++;
        size_t suffix = strlen(record) + 1;
        memcpy(candidate + prefix, record, suffix);
        record += suffix;
        if (strcmp(name, candidate) == 0) {
            const uint8_t *value = (const uint8_t *)record;
            return value[0] | (uint32_t)value[1] << 8 | (uint32_t)value[2] << 16;
        }
        record += 3;
    }
    return unicode_range_name(name);
}

static uint32_t unicode_range_name(const char *name) {
    const char *hex = NULL;
    for (const char *p = name; *p; p++) {
        if (*p == '-') hex = p + 1;
    }
    if (!hex) return UINT32_MAX;
    size_t length = strlen(hex);
    if (length < 4 || length > 6 || (length > 4 && *hex == '0')) return UINT32_MAX;
    uint32_t scalar = 0;
    for (const char *p = hex; *p; p++) {
        if (*p >= '0' && *p <= '9') scalar = scalar * 16 + (uint32_t)(*p - '0');
        else if (*p >= 'A' && *p <= 'F') scalar = scalar * 16 + (uint32_t)(*p - 'A') + 10;
        else return UINT32_MAX;
    }
    for (unsigned i = 0; i < sizeof unicode_name_ranges / sizeof *unicode_name_ranges; i++) {
        if (unicode_name_ranges[i].first <= scalar && scalar <= unicode_name_ranges[i].last &&
            strlen(unicode_name_ranges[i].prefix) == (size_t)(hex - name) &&
            strncmp(name, unicode_name_ranges[i].prefix, (size_t)(hex - name)) == 0) return scalar;
    }
    return UINT32_MAX;
}

#endif
