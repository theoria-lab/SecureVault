/*
 * SecureVault Pro - Encryption Engine (encrypt.c)
 * ================================================
 * Native C executable for cyclical XOR byte-by-byte file encryption.
 * 
 * BCA Academic Principles Demonstrated:
 * - File I/O streams (fopen, fread, fwrite, fclose)
 * - Command-line argument parsing (argc, argv)
 * - Array-based cyclical key rotation
 * - Low-level byte manipulation operators (XOR ^)
 * - Error handling with return codes
 *
 * Usage: encrypt.exe <input_file> <output_file> <passkey>
 * Compile: gcc -o encrypt.exe encrypt.c
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define BUFFER_SIZE 4096

int main(int argc, char *argv[]) {
    FILE *input_fp = NULL;
    FILE *output_fp = NULL;
    unsigned char buffer[BUFFER_SIZE];
    size_t bytes_read = 0;
    size_t key_len = 0;
    size_t key_index = 0;
    size_t i = 0;
    size_t total_bytes = 0;

    /* Validate command-line arguments - exactly 3 required */
    if (argc != 4) {
        fprintf(stderr, "Usage: %s <input_file> <output_file> <passkey>\n", argv[0]);
        return 1;
    }

    const char *input_path = argv[1];
    const char *output_path = argv[2];
    const char *passkey = argv[3];

    /* Validate passkey is not empty */
    key_len = strlen(passkey);
    if (key_len == 0) {
        fprintf(stderr, "Error: Passkey cannot be empty.\n");
        return 2;
    }

    /* Open input file in binary read mode */
    input_fp = fopen(input_path, "rb");
    if (input_fp == NULL) {
        fprintf(stderr, "Error: Cannot open input file '%s'.\n", input_path);
        return 3;
    }

    /* Open output file in binary write mode */
    output_fp = fopen(output_path, "wb");
    if (output_fp == NULL) {
        fprintf(stderr, "Error: Cannot create output file '%s'.\n", output_path);
        fclose(input_fp);
        return 4;
    }

    /*
     * Core Encryption Algorithm:
     * Process file in buffered chunks for memory efficiency.
     * Apply cyclical XOR - each byte is XOR'd with the corresponding
     * passkey character. When the key is exhausted, cycle back to index 0.
     * XOR property: A ^ K = E, E ^ K = A (symmetric encryption/decryption)
     */
    key_index = 0;
    while ((bytes_read = fread(buffer, 1, BUFFER_SIZE, input_fp)) > 0) {
        for (i = 0; i < bytes_read; i++) {
            /* XOR each byte with the current key character */
            buffer[i] = buffer[i] ^ (unsigned char)passkey[key_index];
            /* Cycle the key index using modulo arithmetic */
            key_index = (key_index + 1) % key_len;
        }
        /* Write encrypted chunk to output file */
        if (fwrite(buffer, 1, bytes_read, output_fp) != bytes_read) {
            fprintf(stderr, "Error: Write failure on output file.\n");
            fclose(input_fp);
            fclose(output_fp);
            return 5;
        }
        total_bytes += bytes_read;
    }

    /* Check for read errors on input stream */
    if (ferror(input_fp)) {
        fprintf(stderr, "Error: Read failure on input file.\n");
        fclose(input_fp);
        fclose(output_fp);
        return 6;
    }

    /* Cleanup file handles */
    fclose(input_fp);
    fclose(output_fp);

    /* Output success marker with byte count for PHP to parse */
    fprintf(stdout, "OK:%zu", total_bytes);
    return 0;
}
