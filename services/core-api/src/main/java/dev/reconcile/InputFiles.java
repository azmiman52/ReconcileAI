package dev.reconcile;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.zip.*;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

final class InputFiles {
    private static Matching.Invalid invalid(String side,String reason) {
        return new Matching.Invalid(side,1,"file",reason);
    }
    static byte[] decode(String side,byte[] data) {
        if (data.length>5*1024*1024) throw invalid(side,"File exceeds 5 MiB");
        try {
            if (data.length>=5 && new String(data,0,5,StandardCharsets.US_ASCII).equals("%PDF-")) {
                try(var doc=Loader.loadPDF(data)) {
                    if (doc.isEncrypted() || doc.getNumberOfPages()>50) throw invalid(side,"Expected at most 50 unencrypted pages");
                    var text=new PDFTextStripper().getText(doc).strip();
                    if (text.isEmpty()) throw invalid(side,"Expected a text PDF with CSV lines");
                    return text.getBytes(StandardCharsets.UTF_8);
                }
            }
            if (data.length<2 || data[0]!='P' || data[1]!='K') return data;
            try(var zip=new ZipInputStream(new ByteArrayInputStream(data))) {
                byte[] buffer=new byte[8192];
                int entries=0,total=0;
                while(zip.getNextEntry()!=null) {
                    if (++entries>256) throw invalid(side,"Too many workbook entries");
                    for(int n;(n=zip.read(buffer))!=-1;) {
                        total+=n;
                        if(total>16*1024*1024) throw invalid(side,"Expanded workbook too large");
                    }
                }
            }
            try(var book=new XSSFWorkbook(new ByteArrayInputStream(data))) {
                if(book.getNumberOfSheets()!=1 || book.isMacroEnabled() || !book.getExternalLinksTable().isEmpty())
                    throw invalid(side,"Use one plain worksheet without links or macros");
                var sheet=book.getSheetAt(0);
                if(sheet.getLastRowNum()>10000) throw invalid(side,"Too many rows");
                var out=new StringBuilder();
                for(int i=0;i<=sheet.getLastRowNum();i++){
                    var row=sheet.getRow(i);
                    if(row==null || row.getLastCellNum()>7) throw invalid(side,"Missing row or extra fields");
                    for(int j=0;j<row.getLastCellNum();j++){
                        if(j>0) out.append(',');
                        var cell=row.getCell(j);
                        if(cell==null) continue;
                        if((j==0 || (side.equals("settlements") && j==1)) && cell.getCellType()!=CellType.STRING)
                            throw new Matching.Invalid(side,i+1,"identifier","Store identifiers as text to preserve leading zeros");
                        String value=switch(cell.getCellType()){
                            case STRING -> cell.getStringCellValue();
                            case NUMERIC -> DateUtil.isCellDateFormatted(cell)
                                ? cell.getLocalDateTimeCellValue().toLocalDate().toString()
                                : java.math.BigDecimal.valueOf(cell.getNumericCellValue()).stripTrailingZeros().toPlainString();
                            case BLANK -> "";
                            default -> throw invalid(side,"Only plain values are permitted");
                        };
                        if(value.length()>128 || !value.matches("[A-Za-z0-9_.-]*"))
                            throw new Matching.Invalid(side,i+1,"cell","Invalid sheet value");
                        out.append(value);
                    }
                    out.append('\n');
                }
                return out.toString().getBytes(StandardCharsets.UTF_8);
            }
        } catch(Matching.Invalid e){ throw e; }
        catch(IOException | RuntimeException e){ throw invalid(side,"Cannot read document"); }
    }
}
