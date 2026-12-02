// @ts-check

// oxlint-disable-next-line unicorn/prefer-module -- Tree-sitter loads grammar dependencies as CommonJS.
module.exports = {
  primitiveTypeKeywords: [
    '_Bool', '__int8', '__int16', '__int32', '__int64', '__int128', 'bool', 'char', 'int', 'float', 'double', 'void',
    '_Float16', '_Float32', '_Float64', '_Float128',
    '_Float32x', '_Float64x', '_Float128x',
    '_Decimal32', '_Decimal64', '_Decimal96', '_Decimal128', '_Decimal64x', '_Decimal128x',
    '__int128', '__bf16', '__fp16', '__float80', '__float128', '__ibm128',
  ],
};
