"""Generate scanner tables from Unicode 17.0.0 DerivedName.txt, NameAliases.txt and the Unicode license."""

from pathlib import Path
import sys

BLOCK_SIZE = 16


def main():
    derived, aliases, license_file = map(Path, sys.argv[1:])
    names, ranges = read_names(derived, aliases)
    offsets, records = encode_blocks(names)
    header = "\n".join([
        "/*", license_file.read_text().rstrip(), "*/",
        "// Generated from Unicode 17.0.0 by script/generateUnicodeNames.py.",
        "#ifndef TREE_SITTER_C_UNICODE_NAME_DATA_H_", "#define TREE_SITTER_C_UNICODE_NAME_DATA_H_",
        f"#define UNICODE_NAME_MAX {max(map(len, names))}",
        "static const struct { const char *prefix; uint32_t first, last; } unicode_name_ranges[] = {",
        *ranges, "};", "static const uint32_t unicode_name_blocks[] = {", *offsets, "};",
        "static const char unicode_name_data[] =", *records, ";", "#endif", "",
    ])
    Path("src/unicodeNameData.h").write_text(header)


def read_names(derived, aliases):
    names = {}
    ranges = []
    for source in (derived, aliases):
        lines = source.read_text().splitlines()
        if lines[0] != f"# {source.stem}-17.0.0.txt":
            raise ValueError(f"Expected Unicode 17.0.0 {source.stem} data")
        for line in lines:
            fields = line.partition("#")[0].strip().split(";")
            if len(fields) < 2:
                continue
            code, name = (value.strip() for value in fields[:2])
            if "*" in name:
                bounds = code.split("..")
                first, last = bounds[0], bounds[-1]
                assert name.endswith("*")
                ranges.append(f'    {{"{name[:-1]}", 0x{first}, 0x{last}}},')
            else:
                names[name] = int(code, 16)
    return names, ranges


def encode_blocks(names):
    blocks = []
    records = []
    offset = 0
    previous = ""
    for i, (name, scalar) in enumerate(sorted(names.items())):
        if i % BLOCK_SIZE == 0:
            blocks.append(offset)
            previous = ""
        prefix = 0
        while prefix < min(len(previous), len(name)) and previous[prefix] == name[prefix]:
            prefix += 1
        suffix = name[prefix:]
        value = "".join(octal(byte) for byte in scalar.to_bytes(3, "little"))
        records.append(f'    "{octal(prefix)}{suffix}\\000{value}"')
        offset += len(suffix) + 5
        previous = name
    blocks.append(offset)
    offsets = [", ".join(map(str, blocks[i : i + 12])) + "," for i in range(0, len(blocks), 12)]
    return offsets, records


def octal(byte):
    return f"\\{byte:03o}"


if __name__ == "__main__":
    main()
